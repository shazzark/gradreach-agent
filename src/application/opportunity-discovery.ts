import { canRefresh } from '../domain/evidence-freshness.ts';
import { extractGuidance } from '../domain/application-guidance.ts';
import { recordNotice, type SearchNotice } from '../domain/search-notices.ts';
import { DEFAULT_DISCOVERY_SCHEDULE, MAX_DAILY_SEARCHES, searchesUsedOnDay, type DiscoveryRun, type DiscoverySchedule } from './automatic-discovery.ts';
import { getLocalDateKey } from '../domain/outreach-queue.ts';
import { createHash, randomUUID } from 'node:crypto';
import type { ApplicantProfile } from '../domain/applicant-profile.ts';
import type { OfficialEvidence, ProgramRecord } from '../domain/program-assessment.ts';
import { assessOpportunityFit, parseProgramRecord } from '../domain/program-assessment.ts';
import { matchingResearchInterests } from '../domain/research-interest-match.ts';
import { opportunityTypeForSource, officialOpportunitySources } from '../config/official-opportunity-hosts.ts';
import { isSafeOpenWebUrl } from './open-web-safety.ts';
import { fetchOfficialPage, openWebEvidenceHtml, extractOfficialPageExcerpt } from './research-discovery.ts';
import { safeFailureRecord } from '../infrastructure/sanitized-failure.ts';
import type { SearchProvider } from '../infrastructure/brave-search-provider.ts';
import { OPPORTUNITY_DISCOVERY_LIMITS, type OpportunityDiscoveryRun, type OpportunitySearchSource, type OpportunitySourceRun, type OpportunityStopReason } from '../domain/opportunity-discovery.ts';
import { OFFICIAL_INSTITUTION_BY_HOST } from '../config/official-host-allowlist.ts';

export interface OpportunityDiscoveryRepositories {
  discoverySchedule: {
    get(): Promise<DiscoverySchedule | undefined>;
    reserveSearch(day: string, used: number, limit: number): Promise<boolean>;
    acquireManualSearch(token: string): Promise<boolean>;
    releaseManualSearch(token: string): Promise<void>;
  };
  discoveryRuns: { list(limit: number): Promise<DiscoveryRun[]> };
  opportunityDiscoveryRuns: {
    claim(run: OpportunityDiscoveryRun): Promise<boolean>;
    recordProgress(run: OpportunityDiscoveryRun): Promise<void>;
    recordSource(runId: string, source: OpportunitySourceRun): Promise<void>;
    finish(run: OpportunityDiscoveryRun): Promise<boolean>;
  };
  opportunities: {
    list?(): Promise<ProgramRecord[]>;
    reserveRecheck?(previous: ProgramRecord, now: Date): Promise<boolean>;
    refreshEvidence?(previous: ProgramRecord, fresh: ProgramRecord): Promise<'source_changed' | 'source_refreshed' | 'recheck_failed'>;
    saveDiscovered(program: ProgramRecord): Promise<{ id: string; duplicate: boolean; reason?: 'source' | 'identity' }>;
  };
}

const SOURCE_TERMS: Record<OpportunitySearchSource, string> = {
  university: '(MSc OR "master of science" OR "master programme" OR "graduate program")',
  scholarship: '(scholarship OR funding OR "Erasmus Mundus" OR DAAD)',
  company: '("graduate program" OR "graduate programme" OR "early career" OR "recent graduate")',
};

const COUNTRY_ALIASES: Record<string, string[]> = {
  'Bosnia and Herzegovina': ['Bosnia and Herzegovina', 'Bosnia'],
  Czechia: ['Czechia', 'Czech Republic'],
  'South Korea': ['South Korea', 'Republic of Korea'],
  'United Kingdom': ['United Kingdom', 'UK'],
  'United States': ['United States', 'USA', 'U.S.'],
};

function exactHost(value: string, hosts: readonly string[]): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && hosts.includes(url.hostname.toLowerCase());
  } catch { return false; }
}

function countryIsOnOfficialPage(excerpt: string, country: string): boolean {
  const candidates = COUNTRY_ALIASES[country] ?? [country];
  const text = excerpt.toLocaleLowerCase('en');
  return candidates.some((candidate) => text.includes(candidate.toLocaleLowerCase('en')));
}

// Source constraints are applied to fetched evidence, never to the Gemini query.
function webQuery(source: OpportunitySearchSource, country: string, interests: string[], fields: string[]) {
  const goal = {
    university: 'university MSc programs and admissions',
    scholarship: 'masters scholarships and postgraduate funding',
    company: 'graduate training programmes for recent graduates',
  }[source];
  const topics = [...new Set([...interests, ...fields])].join(', ').replace(/\bsite:\S*/gi, '');
  return ('Find official ' + goal + ' in ' + country + ' related to ' + topics).slice(0, 590);
}

function buildSearchQuery(source: OpportunitySearchSource, country: string, hosts: readonly string[], interests: string[]): string {
  const hostFilter = hosts.slice(0, 8).map((host) => `site:${host}`).join(' OR ');
  const interestFilter = interests.slice(0, 8).map((interest) => `"${interest.replace(/["\\]/g, '').slice(0, 72)}"`).join(' OR ');
  let query = `(${hostFilter}) ${SOURCE_TERMS[source]} "${country.slice(0, 80)}" (${interestFilter})`;
  while (query.length > 590 && interests.length > 1) {
    interests = interests.slice(0, -1);
    query = `(${hostFilter}) ${SOURCE_TERMS[source]} "${country.slice(0, 80)}" (${interests.slice(0, 8).map((interest) => `"${interest.replace(/["\\]/g, '').slice(0, 72)}"`).join(' OR ')})`;
  }
  if (!hostFilter || !interestFilter || query.length > 600) throw new Error('invalid_query_parameters');
  return query;
}

function pageTitle(html: string): string {
  const title = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1] ?? html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1];
  const cleaned = title ? extractOfficialPageExcerpt(title, 200) : '';
  return cleaned;
}

function evidence(sourceUrl: string, checkedAt: string, excerpt: string): OfficialEvidence {
  return { sourceUrl, checkedAt, excerpt: excerpt.slice(0, 1200), uncertainty: '', verification: 'unreviewed' };
}

function canonicalSourceForId(value: string): string {
  const url = new URL(value);
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/$/, '');
}

function sourceFacts(text: string): { instructions?: string; funding?: string; compensation?: string; eligibility?: string; deadline?: { value: string; excerpt: string } } {
  const sentences = text.split(/(?<=[.!?])\s+/).map((item) => item.trim()).filter(Boolean);
  const statesFact = (sentence: string) => !/\b(?:not\s+(?:stated|specified|available|provided|offered)|unknown|unspecified|no\s+(?:funding|scholarships?|stipends?|grants?|fee waivers?|salary|compensation)|does not state)\b/i.test(sentence);
  const instructions = extractGuidance(text).route;
  const funding = sentences.find((sentence) => statesFact(sentence) && /\b(scholarship|funding|stipend|grant|fee waiver)\b/i.test(sentence));
  const compensation = sentences.find((sentence) => statesFact(sentence) && /\b(salary|compensation|paid|pay range|hourly rate|base pay)\b/i.test(sentence));
  const eligibility = sentences.find((sentence) => /\b(eligib|must have|required qualification|applicants must|degree required)\b/i.test(sentence));
  const deadlineSentence = sentences.find((sentence) => /\b(deadline|apply by|applications? (?:close|due)|closing date)\b/i.test(sentence));
  const iso = deadlineSentence?.match(/\b20\d{2}-[01]\d-[0-3]\d\b/)?.[0];
  const named = deadlineSentence?.match(/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+20\d{2}\b/i)?.[0];
  const deadlineDate = iso ?? (named && Number.isFinite(Date.parse(named)) ? new Date(named).toISOString().slice(0, 10) : undefined);
  return {
    ...(instructions ? { instructions } : {}),
    ...(funding ? { funding: funding.slice(0, 400) } : {}),
    ...(compensation ? { compensation: compensation.slice(0, 400) } : {}),
    ...(eligibility ? { eligibility: eligibility.slice(0, 400) } : {}),
    ...(deadlineSentence && deadlineDate ? { deadline: { value: `${deadlineDate}T00:00:00.000Z`, excerpt: deadlineSentence.slice(0, 400) } } : {}),
  };
}

function createRecord(input: {
  html: string; sourceUrl: string; source: OpportunitySearchSource; organization: string;
  country: string; fields: string[]; checkedAt: string;
}): ProgramRecord | undefined {
  const excerpt = extractOfficialPageExcerpt(input.html, 1200);
  const title = pageTitle(input.html);
  if (!excerpt || !title) return undefined;
  if (input.source === 'university' && !/\b(?:m\.?\s?sc\.?|master(?:'s|s)?\s+of\s+science)\b/i.test(`${title} ${excerpt}`)) return undefined;
  const type = opportunityTypeForSource(input.source);
  const factEvidence = sourceFacts(excerpt);
  const rootEvidence = evidence(input.sourceUrl, input.checkedAt, excerpt);
  const program: Record<string, unknown> = {
    id: `opportunity-${createHash('sha256').update(`${type}|${input.country}|${canonicalSourceForId(input.sourceUrl)}`).digest('hex').slice(0, 32)}`,
    type,
    institution: input.source === 'university'
      ? (OFFICIAL_INSTITUTION_BY_HOST as Record<string, string>)[new URL(input.sourceUrl).hostname.toLowerCase()] ?? 'Institution not established'
      : input.organization,
    name: title,
    country: input.country,
    intake: '',
    sourceEvidence: rootEvidence,
    lastCheckedAt: input.checkedAt,
  };
  const normalizedExcerpt = excerpt.toLocaleLowerCase('en');
  const statedField = input.fields.find((field) => field.trim() && normalizedExcerpt.includes(field.trim().toLocaleLowerCase('en')));
  if (statedField) program.field = statedField;
  const degree = title.match(/\b(MSc|M\.Sc\.|master(?:'s)?(?:\s+of\s+science)?)\b/i)?.[0];
  if (degree) program.degree = degree;
  if (factEvidence.instructions) program.applicationInstructions = {
    summary: factEvidence.instructions, evidence: evidence(input.sourceUrl, input.checkedAt, factEvidence.instructions),
  };
  if (factEvidence.funding) program.fundingDetails = { summary: factEvidence.funding, evidence: evidence(input.sourceUrl, input.checkedAt, factEvidence.funding) };
  if (input.source === 'company' && factEvidence.compensation) program.compensation = { summary: factEvidence.compensation, evidence: evidence(input.sourceUrl, input.checkedAt, factEvidence.compensation) };
  if (factEvidence.eligibility) program.eligibility = { summary: factEvidence.eligibility, evidence: evidence(input.sourceUrl, input.checkedAt, factEvidence.eligibility) };
  if (factEvidence.deadline) program.deadline = { date: factEvidence.deadline.value, evidence: evidence(input.sourceUrl, input.checkedAt, factEvidence.deadline.excerpt) };
  if (input.source !== 'university' && !countryIsOnOfficialPage(excerpt, input.country)) return undefined;
  return parseProgramRecord(program, { allowUnreviewedEvidence: true });
}

function zeroCounts(): OpportunityDiscoveryRun['counts'] {
  return { searches: 0, results: 0, pagesFetched: 0, interestMatches: 0, saved: 0, duplicates: 0, rejected: 0, failures: 0 };
}

function zeroSource(country: string, source: OpportunitySearchSource, hosts: readonly string[], state: OpportunitySourceRun['state'] = 'completed'): OpportunitySourceRun {
  return { country, source, hosts: [...hosts], state, counts: zeroCounts(), stopReasons: [] };
}

function reasonOnce(target: OpportunityStopReason[], reason: OpportunityStopReason): void {
  if (!target.includes(reason)) target.push(reason);
}

function safeFailureReason(error: unknown): OpportunityStopReason {
  const failure = safeFailureRecord(error);
  return failure.kind === 'missing_configuration' ? 'missing_configuration' : 'provider_failure';
}

/** Runs one owner-triggered, bounded sweep. Queries and provider response bodies never enter the run record. */
interface OpportunityDiscoveryInput {
  trigger?: 'manual' | 'scheduled';
  web?: boolean;
  country?: string;
  repositories: OpportunityDiscoveryRepositories;
  profile: ApplicantProfile | undefined;
  provider: SearchProvider;
  requestId: string;
  now?: () => Date;
  fetchPage?: (url: string, hosts: string[]) => Promise<{ url: string; html: string }>;
}

export async function runOpportunityDiscovery(input: OpportunityDiscoveryInput): Promise<OpportunityDiscoveryRun> {
  if (!/^[A-Fa-f0-9-]{36}$/.test(input.requestId)) throw new Error('Invalid opportunity discovery request ID');
  if (input.country && !input.profile?.applicant.target.countries.includes(input.country)) throw new Error('Choose a configured country');
  const token = randomUUID();
  const schedule = input.repositories.discoverySchedule;
  if (!await schedule.acquireManualSearch(token)) throw new Error('Manual search already running');
  try {
    return await searchOpportunities(input);
  } finally {
    await schedule.releaseManualSearch(token);
  }
}

async function recheckOldest(input: OpportunityDiscoveryInput, run: OpportunityDiscoveryRun, now: Date) {
  const repository = input.repositories.opportunities;
  if (!repository.list || !repository.refreshEvidence) return;
  const candidates = (await repository.list()).filter(item => run.countries.includes(item.country) && canRefresh(item, now))
    .sort((a, b) => Date.parse(a.sourceEvidence!.checkedAt) - Date.parse(b.sourceEvidence!.checkedAt));
  for (const item of candidates) {
    const url = item.sourceEvidence!.sourceUrl;
    const definition = officialOpportunitySources(item.country).find(d =>
      opportunityTypeForSource(d.source) === item.type && exactHost(url, d.hosts));
    if (!definition || !isSafeOpenWebUrl(url) || new URL(url).port) continue;
    if (repository.reserveRecheck && !await repository.reserveRecheck(item, now)) continue;
    const fetched = await (input.fetchPage ?? ((target, hosts) => fetchOfficialPage(target, hosts, fetch, () => { throw new Error('Source moved'); }, true)))(url, [...definition.hosts]);
    run.counts.pagesFetched++;
    if (fetched.url !== url) return 'recheck_failed';
    const html = openWebEvidenceHtml(fetched.html);
    const fresh = createRecord({ html, sourceUrl: url, source: definition.source, country: item.country,
      organization: definition.organization, fields: input.profile!.applicant.target.fields, checkedAt: now.toISOString() });
    if (!fresh || !countryIsOnOfficialPage(fresh.sourceEvidence!.excerpt, item.country)) return 'recheck_failed';
    return repository.refreshEvidence(item, fresh);
  }
}

async function searchOpportunities(input: OpportunityDiscoveryInput): Promise<OpportunityDiscoveryRun> {
  const now = input.now ?? (() => new Date());
  const id = `opportunity_${createHash('sha256').update(input.requestId).digest('hex').slice(0, 36)}`;
  const startedAt = now().toISOString();
  const profile = input.profile;
  const countries = input.country ? [input.country] : profile?.applicant.target.countries.slice(0, OPPORTUNITY_DISCOVERY_LIMITS.countriesPerRun) ?? [];
  const run: OpportunityDiscoveryRun = {
    system: 'opportunity', id, trigger: input.trigger ?? 'manual', startedAt, countries, state: 'running',
    counts: zeroCounts(), sources: [], stopReasons: [],
  };
  if (!(await input.repositories.opportunityDiscoveryRuns.claim(run))) return run;
  const persistCounts = async () => input.repositories.opportunityDiscoveryRuns.recordProgress(run);
  const persistSource = async (source: OpportunitySourceRun) => {
    const index = run.sources.findIndex((item) => item.country === source.country && item.source === source.source && item.hosts.join(',') === source.hosts.join(','));
    if (index >= 0) run.sources[index] = source; else run.sources.push(source);
    await input.repositories.opportunityDiscoveryRuns.recordSource(run.id, source);
  };

  try {
    if (!profile) {
      reasonOnce(run.stopReasons, 'missing_configuration');
      run.state = 'failed';
    } else if (!countries.length) {
      reasonOnce(run.stopReasons, 'missing_configuration');
      run.state = 'failed';
    } else if (!profile.applicant.target.researchInterests.length) {
      reasonOnce(run.stopReasons, 'missing_research_interests');
      run.state = 'failed';
    } else {
      const interests = profile.applicant.target.researchInterests.map((item) => item.trim()).filter(Boolean);
      let pageBudget = OPPORTUNITY_DISCOVERY_LIMITS.pageFetchesPerRun;
      let hadFailure = false;
      const schedule = await input.repositories.discoverySchedule.get() ?? DEFAULT_DISCOVERY_SCHEDULE;
      const day = getLocalDateKey(startedAt, schedule.timeZone);
      const used = searchesUsedOnDay(schedule, await input.repositories.discoveryRuns.list(100), new Date(startedAt));
      sweep: for (const country of countries) {
        const sources = input.web
          ? (['university', 'scholarship', 'company'] as const).map(source => ({ source, organization: '', hosts: [] as string[] }))
          : officialOpportunitySources(country);
        for (const definition of sources) {
          const source = zeroSource(country, definition.source, definition.hosts);
          if (!input.web && source.source === 'university' && source.hosts.length === 0) {
            source.state = 'skipped';
            reasonOnce(source.stopReasons, 'no_verified_host');
            reasonOnce(run.stopReasons, 'no_verified_host');
            await persistSource(source);
            continue;
          }
          try {
            const query = input.web
              ? webQuery(source.source, country, interests, profile.applicant.target.fields)
              : buildSearchQuery(source.source, country, source.hosts, interests);
            if (!await input.repositories.discoverySchedule.reserveSearch(day, used, MAX_DAILY_SEARCHES)) {
              source.state = 'skipped';
              reasonOnce(source.stopReasons, 'budget_exhausted');
              reasonOnce(run.stopReasons, 'budget_exhausted');
              await persistSource(source);
              hadFailure = true;
              break sweep;
            }
            source.counts.searches = 1;
            run.counts.searches += 1;
            if (input.web && run.counts.searches === 1) {
              await persistCounts();
              const result = await recheckOldest(input, run, now()).catch(() => 'recheck_failed' as const);
              if (result) {
                pageBudget--;
                reasonOnce(run.stopReasons, result);
              }
            }
            const searchOptions = {
              onNotice: (code: SearchNotice) => recordNotice(run, code),
              count: OPPORTUNITY_DISCOVERY_LIMITS.resultsPerSearch,
              acceptsUrl: (url: string) => input.web ? isSafeOpenWebUrl(url) : exactHost(url, source.hosts),
              reserveFallback: async () => {
                if (!await input.repositories.discoverySchedule.reserveSearch(day, used, MAX_DAILY_SEARCHES)) {
                  reasonOnce(run.stopReasons, 'budget_exhausted');
                  reasonOnce(source.stopReasons, 'budget_exhausted');
                  hadFailure = true;
                  return false;
                }
                source.counts.searches++;
                run.counts.searches++;
                await persistCounts();
                return true;
              },
            };
            const page = input.provider.searchPage
              ? await input.provider.searchPage(query, searchOptions)
              : { results: await input.provider.search(query, searchOptions), moreResultsAvailable: false, paginationKnown: false };
            source.counts.results = page.results.length;
            run.counts.results += page.results.length;
            if (!page.results.length) reasonOnce(source.stopReasons, 'no_results');
            for (const result of page.results.slice(0, OPPORTUNITY_DISCOVERY_LIMITS.resultsPerSearch)) {
              if (input.web ? !isSafeOpenWebUrl(result.url) : !exactHost(result.url, source.hosts)) {
                source.counts.rejected++; run.counts.rejected++;
                reasonOnce(source.stopReasons, 'unverified_result_host');
                continue;
              }
              if (pageBudget <= 0) {
                source.counts.rejected++; run.counts.rejected++;
                reasonOnce(source.stopReasons, 'page_fetch_budget');
                continue;
              }
              pageBudget--;
              let fetched: { url: string; html: string };
              try {
                fetched = await (input.fetchPage ?? ((url, hosts) => fetchOfficialPage(url, hosts, fetch, undefined, input.web ?? false)))(result.url, [...source.hosts]);
              } catch {
                source.counts.failures++; run.counts.failures++;
                reasonOnce(source.stopReasons, 'page_fetch_failed');
                hadFailure = true;
                continue;
              }
              source.counts.pagesFetched++; run.counts.pagesFetched++;
              if (input.web ? !isSafeOpenWebUrl(fetched.url) : !exactHost(fetched.url, source.hosts)) {
                source.counts.rejected++; run.counts.rejected++;
                reasonOnce(source.stopReasons, 'unverified_result_host');
                continue;
              }
              const checkedAt = now().toISOString();
              const html = input.web ? openWebEvidenceHtml(fetched.html) : fetched.html;
              const excerpt = extractOfficialPageExcerpt(html, 1200);
              if (!matchingResearchInterests(excerpt, interests).length) {
                source.counts.rejected++; run.counts.rejected++;
                reasonOnce(source.stopReasons, 'no_interest_match');
                continue;
              }
              if ((input.web || source.source !== 'university') && !countryIsOnOfficialPage(excerpt, country)) {
                source.counts.rejected++; run.counts.rejected++;
                reasonOnce(source.stopReasons, 'country_not_confirmed');
                continue;
              }
              source.counts.interestMatches++; run.counts.interestMatches++;
              let record: ProgramRecord | undefined;
              try {
                const fetchedHost = new URL(fetched.url).hostname.toLowerCase();
                if (input.web && ((source.source === 'scholarship' && !/\b(scholarships?|bursar(?:y|ies)|fellowships?|funding)\b/i.test(excerpt)) ||
                  (source.source === 'company' && !/\b(graduate (?:program(?:me)?|scheme)|early career|recent graduates?)\b/i.test(excerpt)))) {
                  reasonOnce(source.stopReasons, 'invalid_official_record');
                  source.counts.rejected++; run.counts.rejected++;
                  continue;
                }
                const reviewed = input.web && officialOpportunitySources(country).find(item =>
                  item.source === source.source && exactHost(result.url, item.hosts) && exactHost(fetched.url, item.hosts));
                const organization = input.web ? (reviewed ? reviewed.organization : fetchedHost) : fetchedHost === 'www2.daad.de' ? 'DAAD'
                  : definition.hosts.includes('erasmus-plus.ec.europa.eu') && source.source === 'scholarship' ? 'Erasmus+' : definition.organization;
                record = createRecord({ html, sourceUrl: fetched.url, source: source.source, organization, country, fields: profile.applicant.target.fields, checkedAt });
                if (input.web && record?.sourceEvidence && !reviewed) {
                  record.sourceEvidence.uncertainty = 'Unverified web source. Confirm the details directly with the institution before applying.';
                  if (source.source === 'university') record.institution = fetchedHost;
                }
                if (record) record.fitExplanation = assessOpportunityFit(record, profile);
              } catch { /* Malformed source details stop at the record validator. */ }
              if (!record) {
                source.counts.rejected++; run.counts.rejected++;
                reasonOnce(source.stopReasons, 'invalid_official_record');
                continue;
              }
              const saved = await input.repositories.opportunities.saveDiscovered(record);
              if (saved.duplicate) {
                source.counts.duplicates++; run.counts.duplicates++;
                reasonOnce(source.stopReasons, saved.reason === 'source' ? 'duplicate_source' : 'duplicate_identity');
              } else {
                source.counts.saved++; run.counts.saved++;
                (run.savedOpportunityIds ??= []).push(record.id);
                reasonOnce(source.stopReasons, 'saved');
              }
              await persistCounts();
            }
          } catch (error) {
            source.state = 'failed';
            source.counts.failures++; run.counts.failures++;
            const reason = safeFailureReason(error);
            reasonOnce(source.stopReasons, reason);
            reasonOnce(run.stopReasons, reason);
            hadFailure = true;
          }
          if (source.counts.failures) source.state = 'failed';
          await persistSource(source);
          await persistCounts();
        }
      }
      run.state = hadFailure ? (run.sources.some((source) => source.state === 'completed') ? 'partial' : 'failed') : 'completed';
    }
  } catch {
    run.state = 'failed';
    reasonOnce(run.stopReasons, 'provider_failure');
    run.counts.failures++;
  }
  run.completedAt = now().toISOString();
  await input.repositories.opportunityDiscoveryRuns.finish(run);
  return run;
}
