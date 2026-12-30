import { SearchWithBackup } from '../src/infrastructure/search-provider.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseApplicantProfile } from '../src/domain/applicant-profile.ts';
import { candidateReadinessIssue, type ProfessorCandidate } from '../src/domain/outreach-queue.ts';
import { createOutreachDraft } from '../src/application/outreach-draft.ts';
import { approveCandidateForQueue } from '../src/application/outreach-review.ts';
import { DEFAULT_DISCOVERY_SCHEDULE, DISCOVERY_LIMITS, MAX_DAILY_SEARCHES, discoveryRunFailureLabel, discoverySlot, inspectSavedUnreviewedLeads, runManualDiscovery, runAutomaticDiscovery, searchesUsedOnDay, selectNextDiscoveryBatch, validateDiscoverySchedule, type DiscoveryRun, type DiscoverySchedule } from '../src/application/automatic-discovery.ts';
import { failureForHttpStatus } from '../src/infrastructure/sanitized-failure.ts';
import { OFFICIAL_HOSTS_BY_REGION } from '../src/config/official-host-allowlist.ts';
import { firstVerifiedTargetCountries, nextVerifiedTargetCountries } from '../src/domain/discovery-country-coverage.ts';

const profile = parseApplicantProfile({ applicant: {
  fullName: '', email: '', phone: '', nationality: '', currentLocation: '',
  degree: { title: '', institution: '', country: '', graduationYear: null, classification: '', gpa: null, gpaScale: null, gradingScaleDocument: '' },
  target: { degreeLevel: 'masters', intake: '2027', fields: ['Computer Science'], researchInterests: ['Distributed Systems'], countries: ['Japan'], fundingTypes: ['scholarship'], timezone: 'Africa/Lagos' },
  englishEvidence: { testStatus: '', testName: '', score: '', testDate: '', mediumOfInstructionLetter: '' },
  documents: { academicCvPath: '', transcriptPath: '', portfolioUrl: '', githubUrl: '', projectUrls: [] },
} });

function candidate(id: string): ProfessorCandidate {
  return { id, name: `Professor ${id}`, professorName: `Professor ${id}`, institution: 'Kyoto University', country: 'Japan',
    leadType: 'professor_profile', officialProfileUrl: `https://www.kurims.kyoto-u.ac.jp/${id}`, status: 'needs-evidence', approvedForSending: false, priority: 0 };
}

function fakeRepos(candidates: ProfessorCandidate[], schedule: DiscoverySchedule, savedProfile = profile) {
  const runs = new Map<string, DiscoveryRun>();
  const checks = new Map<string, unknown>();
  let candidateSaves = 0;
  let savedSchedule = structuredClone(schedule);
  return {
    repositories: {
      candidates: { async list() { return candidates; }, async save() { candidateSaves += 1; } },
      profile: { async get() { return savedProfile; } },
      schedule: { async get() { return savedSchedule; }, async save(value: DiscoverySchedule) { savedSchedule = structuredClone(value); } },
      runs: { async list(limit: number) { return [...runs.values()].slice(0, limit); }, async claim(run: DiscoveryRun) { if (runs.has(run.id)) return false; runs.set(run.id, run); return true; }, async finish(run: DiscoveryRun) { runs.set(run.id, run); } },
      checks: { async has(id: string, runId: string) { return checks.has(`${runId}:${id}`); }, async list(limit: number) { return [...checks.values()].slice(0, limit) as never[]; }, async save(check: { id: string }) { checks.set(check.id, check); }, },
    }, runs, checks, get candidateSaves() { return candidateSaves; },
    get schedule() { return savedSchedule; },
  };
}

test('country coverage records the 42 evidence-backed countries and leaves three unsupported', () => {
  const verified = Object.keys(OFFICIAL_HOSTS_BY_REGION);
  const configured = [...verified, 'Holy See', 'Monaco', 'San Marino'];
  assert.equal(configured.length, 45);
  assert.equal(configured.filter((country) => Object.hasOwn(OFFICIAL_HOSTS_BY_REGION, country)).length, 42);
  assert.deepEqual(configured.filter((country) => !Object.hasOwn(OFFICIAL_HOSTS_BY_REGION, country)), ['Holy See', 'Monaco', 'San Marino']);
});

test('manual batch selects at most five verified countries in saved profile order', () => {
  assert.deepEqual(firstVerifiedTargetCountries(['Japan', 'Holy See', 'South Korea', 'Canada', 'Monaco', 'Belgium'], OFFICIAL_HOSTS_BY_REGION),
    ['Japan', 'South Korea', 'Canada', 'Belgium']);
  assert.throws(() => firstVerifiedTargetCountries(['Japan'], OFFICIAL_HOSTS_BY_REGION, 0), /limit/);
});

test('manual batch cursor selects the next five verified countries without repeating earlier countries', () => {
  const countries = ['Belgium', 'Holy See', 'Bosnia and Herzegovina', 'Bulgaria', 'Croatia', 'Czechia', 'Denmark', 'Estonia'];
  assert.deepEqual(nextVerifiedTargetCountries(countries, OFFICIAL_HOSTS_BY_REGION, 'Denmark'), ['Estonia']);
  assert.deepEqual(nextVerifiedTargetCountries(countries, OFFICIAL_HOSTS_BY_REGION, 'Belgium', 3), [
    'Bosnia and Herzegovina', 'Bulgaria', 'Croatia',
  ]);
  assert.deepEqual(nextVerifiedTargetCountries(
    ['Denmark', 'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Hungary', 'Iceland', 'Ireland', 'Italy', 'Latvia', 'Liechtenstein'],
    OFFICIAL_HOSTS_BY_REGION, 'Greece', 5, ['Italy'],
  ), ['Hungary', 'Iceland', 'Ireland', 'Latvia', 'Liechtenstein']);
  assert.throws(() => nextVerifiedTargetCountries(countries, OFFICIAL_HOSTS_BY_REGION, 'Holy See'), /verified host/);
  assert.throws(() => nextVerifiedTargetCountries(countries, OFFICIAL_HOSTS_BY_REGION, 'Belgium', 0), /limit/);
});

test('schedule defaults enabled, daily, unpaused, and starts in Africa/Lagos', () => {
  assert.deepEqual(DEFAULT_DISCOVERY_SCHEDULE, { mode: 'allowlist', enabled: true, paused: false, frequency: 'daily', dayOfWeek: 1, time: '09:00', timeZone: 'Africa/Lagos', countries: [] });
  assert.equal(validateDiscoverySchedule(DEFAULT_DISCOVERY_SCHEDULE, ['Japan']).enabled, true, 'an enabled schedule may start with no country selection');
  assert.equal(MAX_DAILY_SEARCHES, 20);
});

test('frequency, timezone, configured-country selection, and request limits are validated', () => {
  assert.equal(discoverySlot({ ...DEFAULT_DISCOVERY_SCHEDULE, frequency: 'daily', time: '09:00' }, new Date('2026-11-04T08:00:00.000Z')), '2026-11-04T09:00[Africa/Lagos]');
  assert.equal(discoverySlot({ ...DEFAULT_DISCOVERY_SCHEDULE, frequency: 'weekly', time: '09:00', dayOfWeek: 1 }, new Date('2026-11-04T08:00:00.000Z')), undefined);
  assert.throws(() => validateDiscoverySchedule({ ...DEFAULT_DISCOVERY_SCHEDULE, timeZone: 'Mars/Olympus' }, ['Japan']), /timezone/i);
  assert.throws(() => validateDiscoverySchedule({ ...DEFAULT_DISCOVERY_SCHEDULE, countries: ['Monaco'] }, ['Japan']), /configured countries/i);
  assert.deepEqual(DISCOVERY_LIMITS, { searchesPerRun: 5, resultsPerSearch: 10, inspectionsPerRun: 20 });
  assert.equal(DISCOVERY_LIMITS.inspectionsPerRun * 10, 200, 'ten full runs cover the 200-professor goal');
});

test('pause blocks provider calls and a due run inspects unreviewed pages without changing candidates', async () => {
  const savedCandidates = Array.from({ length: 6 }, (_, index) => candidate(`lead-${index}`));
  const humanDecided = { ...candidate('accepted-by-human'), discoveryReview: { decision: 'accepted' as const, reviewedAt: '2026-11-03T10:00:00.000Z' } };
  const humanApproved = { ...candidate('approved-by-human'), status: 'approved' as const, approvedForSending: true, approvedAt: '2026-11-03T10:00:00.000Z' };
  savedCandidates.push(humanDecided, humanApproved);
  const before = structuredClone(savedCandidates);
  const data = fakeRepos(savedCandidates, { ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: true, sweepOnce: true, frequency: 'daily', countries: ['Japan'] });
  let searches = 0;
  let fetches = 0;
  const common = {
    repositories: data.repositories,
    configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: Object.fromEntries(Object.entries(OFFICIAL_HOSTS_BY_REGION).map(([country, hosts]) => [country, [...hosts]])),
    countryCodesByRegion: { Japan: 'JP' },
    provider: { async search(_query: string, options?: { count?: number }) { searches += 1; assert.equal(options?.count, 10); return []; } },
    fetchPage: async (url: string) => { fetches += 1; return { url, html: '<p>Research focuses on distributed computing systems and their applications.</p>' }; },
    now: new Date('2026-11-04T08:00:00.000Z'),
  };
  assert.equal((await runAutomaticDiscovery(common)).state, 'paused');
  assert.equal(searches, 0);
  data.repositories.schedule.get = async () => ({ ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: false, sweepOnce: true, frequency: 'daily', countries: ['Japan'] });
  const run = await runAutomaticDiscovery(common);
  assert.equal(run.state, 'completed');
  assert.equal(run.targetingMode, 'query_and_host');
  assert.equal(searches, 1);
  assert.equal(fetches, 6);
  assert.equal(run.counts.inspected, 6);
  assert.equal(data.schedule.enabled, false);
  assert.equal(data.schedule.paused, true);
  assert.deepEqual(data.schedule.countries, []);
  assert.equal(data.candidateSaves, 0);
  assert.deepEqual(savedCandidates, before);
  assert.deepEqual(savedCandidates.slice(-2), [humanDecided, humanApproved]);
});

test('scheduled discovery persists only bounded result rejection diagnostics with its run', async () => {
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: false, frequency: 'daily', countries: ['Japan'] });
  const result = await runAutomaticDiscovery({
    repositories: data.repositories,
    configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: { Japan: 'JP' },
    provider: { async search() { return [{ title: 'Synthetic result', url: 'https://outside.example.org/faculty?secret=query-canary', excerpt: 'Synthetic excerpt' }]; } },
    fetchPage: async (url) => ({ url, html: '' }),
    now: new Date('2026-11-04T08:00:00.000Z'),
  });
  assert.equal(result.state, 'completed');
  assert.deepEqual(result.resultDiagnostics, [{ resultNumber: 1, stage: 'result_validation', reason: 'exact_host', observedHostname: 'outside.example.org', identityConfirmed: false, researchEvidenceFound: false, interestMatched: null }]);
  const stored = data.runs.get('discovery:2026-11-04T09:00[Africa/Lagos]');
  assert.deepEqual(stored?.resultDiagnostics, result.resultDiagnostics);
  assert.equal(JSON.stringify(stored).includes('query-canary'), false);
  assert.equal(JSON.stringify(stored).includes('Synthetic result'), false);
});

test('one-sweep daily run claims up to five saved-order countries with one search each', async () => {
  const countries = ['Belgium', 'Bosnia and Herzegovina', 'Bulgaria', 'Croatia', 'Czechia', 'Denmark', 'Estonia'];
  const savedProfile = { ...profile, applicant: { ...profile.applicant, target: { ...profile.applicant.target, countries } } };
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: false, sweepOnce: true,
    frequency: 'daily', countries: countries.slice(0, 5) }, savedProfile);
  const searched: string[] = [];
  const input = {
    repositories: data.repositories,
    configuredCountries: countries,
    verifiedCountries: countries,
    officialHostsByRegion: Object.fromEntries(countries.map((country) => [country, [...OFFICIAL_HOSTS_BY_REGION[country as keyof typeof OFFICIAL_HOSTS_BY_REGION]]])),
    countryCodesByRegion: { Belgium: 'BE', 'Bosnia and Herzegovina': 'BA', Bulgaria: 'BG', Croatia: 'HR', Czechia: 'CZ', Denmark: 'DK', Estonia: 'EE' },
    provider: { async search(_query: string, options?: { region?: string; count?: number }) {
      assert.equal(options?.count, 10);
      searched.push(options?.region ?? '');
      if (options?.region === 'Bulgaria') throw new Error('synthetic provider failure');
      return [];
    } },
    fetchPage: async (url: string) => ({ url, html: '' }),
    now: new Date('2026-11-04T08:00:00.000Z'),
  };
  const result = await runAutomaticDiscovery(input);
  assert.equal(result.state, 'completed');
  assert.deepEqual(result.countries, countries.slice(0, 5));
  assert.deepEqual(searched, countries.slice(0, 5));
  assert.equal(result.counts.searches, 5);
  assert.deepEqual(result.countryOutcomes?.map(({ country, state }) => ({ country, state })), [
    { country: 'Belgium', state: 'completed' },
    { country: 'Bosnia and Herzegovina', state: 'completed' },
    { country: 'Bulgaria', state: 'failed' },
    { country: 'Croatia', state: 'completed' },
    { country: 'Czechia', state: 'completed' },
  ]);
  assert.equal(result.countryOutcomes?.find(({ country }) => country === 'Bulgaria')?.counts.searches, 1);
  assert.deepEqual(data.schedule.countries, countries.slice(5));
  assert.equal(data.runs.get(`discovery:${discoverySlot(data.schedule, input.now)!}`)?.state, 'completed');

  assert.equal((await runAutomaticDiscovery(input)).state, 'duplicate');
  assert.deepEqual(searched, countries.slice(0, 5), 'a repeated slot must not search again');
  const finalRun = await runAutomaticDiscovery({ ...input, now: new Date('2026-11-05T08:00:00.000Z') });
  assert.equal(finalRun.state, 'completed');
  assert.deepEqual(finalRun.countries, countries.slice(5));
  assert.deepEqual(searched, countries, 'the failed country must not be retried');
  assert.equal(data.schedule.enabled, false);
  assert.equal(data.schedule.paused, true);
  assert.deepEqual(data.schedule.countries, []);
});

test('dry-run batch selection skips prior attempts and fills the next five in saved order', () => {
  const configured = ['Belgium', 'Bosnia and Herzegovina', 'Bulgaria', 'Croatia', 'Czechia', 'Denmark', 'Estonia'];
  const schedule = { ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: false, sweepOnce: true,
    frequency: 'daily' as const, countries: configured.slice(0, 5) };
  const previous: DiscoveryRun[] = [
    { id: 'old-1', scheduledFor: '', startedAt: '', country: 'Belgium', state: 'failed', counts: { searches: 0, results: 0, saved: 0, duplicates: 0, rejections: 0, fetchFailures: 0, inspected: 0, inspectionFailures: 0 } },
    { id: 'old-2', scheduledFor: '', startedAt: '', country: 'Bosnia and Herzegovina', state: 'completed', counts: { searches: 0, results: 0, saved: 0, duplicates: 0, rejections: 0, fetchFailures: 0, inspected: 0, inspectionFailures: 0 } },
    { id: 'interrupted-batch', scheduledFor: '', startedAt: '', countries: configured.slice(0, 5), state: 'running', counts: { searches: 0, results: 0, saved: 0, duplicates: 0, rejections: 0, fetchFailures: 0, inspected: 0, inspectionFailures: 0 } },
  ];
  assert.deepEqual(selectNextDiscoveryBatch(schedule, configured, configured, previous), [
    'Bulgaria', 'Croatia', 'Czechia', 'Denmark', 'Estonia',
  ]);
});

test('automatic checks fail safely when no configured country has a verified host', async () => {
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: false, frequency: 'daily', countries: ['Japan'] });
  let searches = 0;
  const result = await runAutomaticDiscovery({
    repositories: data.repositories, configuredCountries: ['Japan'], verifiedCountries: [],
    officialHostsByRegion: {}, countryCodesByRegion: {}, provider: { async search() { searches += 1; return []; } },
    fetchPage: async (url: string) => ({ url, html: '' }), now: new Date('2026-11-04T08:00:00.000Z'),
  });
  assert.equal(result.state, 'failed');
  assert.equal('failureCode' in result ? result.failureCode : '', 'no_verified_country');
  assert.equal(searches, 0);
});

test('a provider failure is recorded as an explicit provider failure instead of an empty run', async () => {
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: false, frequency: 'daily', countries: ['Japan'] });
  const result = await runAutomaticDiscovery({
    repositories: data.repositories, configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: { Japan: 'JP' },
    provider: { async search() { throw failureForHttpStatus(429, undefined, { responseReceived: true, statusCode: 429 }); } },
    fetchPage: async (url: string) => ({ url, html: '' }), now: new Date('2026-11-04T08:00:00.000Z'),
  });
  assert.equal(result.state, 'failed');
  assert.equal(result.failureCode, 'provider_rate_limited');
  assert.equal(discoveryRunFailureLabel(result.failureCode!), 'Provider rate limited/error (HTTP 429)');
  assert.equal(discoveryRunFailureLabel('provider_error'), 'Provider rate limited/error');
  assert.equal(discoveryRunFailureLabel('no_verified_country'), 'no_verified_country');
});

test('scheduled rechecks append dated recommendations and preserve saved candidate decisions', async () => {
  const saved = candidate('jane-doe');
  saved.professorName = 'Jane Doe';
  const before = structuredClone(saved);
  const data = fakeRepos([saved], { ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: false, frequency: 'daily', countries: ['Japan'] });
  const input = {
    repositories: data.repositories, configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: { Japan: 'JP' },
    provider: { async search() { return []; } },
    fetchPage: async (url: string) => ({ url, html: '<h1>Jane Doe</h1><p>Jane Doe is an Associate Professor who researches distributed systems that preserve service availability during regional network failures.</p>' }),
  };
  const first = await runAutomaticDiscovery({ ...input, now: new Date('2026-11-04T08:00:00.000Z') });
  const second = await runAutomaticDiscovery({ ...input, now: new Date('2026-11-05T08:00:00.000Z') });
  assert.equal(first.state, 'completed');
  assert.equal(second.state, 'completed');
  assert.equal(data.checks.size, 2);
  const records = [...data.checks.values()] as Array<{ checkedAt: string; evidencePackage: { researchQuote?: string; recommendation: string } }>;
  assert.deepEqual(records.map((record) => record.checkedAt).sort(), ['2026-11-04T08:00:00.000Z', '2026-11-05T08:00:00.000Z']);
  assert.ok(records.every((record) => record.evidencePackage.researchQuote?.includes('distributed systems')));
  assert.ok(records.every((record) => record.evidencePackage.recommendation === 'likely relevant'));
  assert.deepEqual(saved, before);
  assert.equal(data.candidateSaves, 0);
});

test('manual evidence inspection is search-free, inspects the saved undecided leads, and preserves decisions', async () => {
  const undecided = Array.from({ length: 7 }, (_, index) => {
    const item = candidate(`manual-${index}`);
    item.professorName = index === 2 ? 'Missing Person' : 'Ada Lovelace';
    return item;
  });
  const humanDecided = { ...candidate('manual-decided'), discoveryReview: { decision: 'accepted' as const, reviewedAt: '2026-11-03T10:00:00.000Z' } };
  const humanApproved = { ...candidate('manual-approved'), status: 'approved' as const, approvedForSending: true, approvedAt: '2026-11-03T10:00:00.000Z' };
  const allCandidates = [...undecided, humanDecided, humanApproved];
  const before = structuredClone(allCandidates);
  const data = fakeRepos(allCandidates, DEFAULT_DISCOVERY_SCHEDULE);
  data.repositories.schedule.get = async () => { throw new Error('inspection must not consult or run the scheduler'); };
  let fetches = 0;
  const result = await inspectSavedUnreviewedLeads({
    repositories: data.repositories,
    verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] },
    now: new Date('2026-11-04T12:00:00.000Z'),
    async fetchPage(url) {
      fetches += 1;
      if (url.endsWith('manual-2')) return { url, html: '<h1>Group of researchers</h1><p>The group studies several areas of computing and technology.</p>' };
      if (url.endsWith('manual-1')) return { url, html: '<h1>Ada Lovelace</h1><p>Ada Lovelace is a Professor who researches quantum optics in modern laboratory applications around the world.</p>' };
      return { url, html: '<h1>Ada Lovelace</h1><p>Ada Lovelace is a Professor who researches distributed systems that preserve service availability during regional network failures.</p>' };
    },
  });
  assert.equal(fetches, 7);
  assert.equal(result.counts.searches, 0);
  assert.equal(result.counts.inspected, 7);
  assert.equal(result.matched, 5);
  assert.equal(result.uncertain, 1);
  assert.equal(result.unlikely, 1);
  assert.equal(result.pending, 0);
  assert.equal(data.checks.size, 7);
  assert.deepEqual(allCandidates, before);
});

test('manual evidence inspection records a failed fetch once without retrying', async () => {
  const saved = candidate('manual-failure');
  const data = fakeRepos([saved], DEFAULT_DISCOVERY_SCHEDULE);
  let fetches = 0;
  const result = await inspectSavedUnreviewedLeads({
    repositories: data.repositories,
    verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] },
    now: new Date('2026-11-04T12:00:00.000Z'),
    async fetchPage() { fetches += 1; throw new Error('offline'); },
  });
  assert.equal(fetches, 1);
  assert.equal(result.counts.inspected, 1);
  assert.equal(result.counts.inspectionFailures, 1);
  assert.equal(result.uncertain, 1);
  assert.equal(data.checks.size, 1);
});

test('run claim prevents a duplicate scheduled slot from searching again', async () => {
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: false, frequency: 'daily', countries: ['Japan'] });
  let searches = 0;
  const input = {
    repositories: data.repositories, configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: { Japan: 'JP' },
    provider: { async search() { searches += 1; return []; } }, fetchPage: async (url: string) => ({ url, html: '<p>Some substantive research content.</p>' }),
    now: new Date('2026-11-04T08:00:00.000Z'),
  };
  assert.equal((await runAutomaticDiscovery(input)).state, 'completed');
  assert.equal((await runAutomaticDiscovery(input)).state, 'duplicate');
  assert.equal(searches, 1);
});

test('scheduled discovery publishes bounded progress only after claiming and persisting its run', async () => {
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: false, frequency: 'daily', countries: ['Japan'] });
  const events: Array<{ jobId: string; state: string; stage: string; completed?: number; total?: number }> = [];
  const result = await runAutomaticDiscovery({
    repositories: data.repositories, configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: { Japan: 'JP' },
    provider: { async search(_query, options) { assert.equal(options?.count, 10); return []; } },
    fetchPage: async (url: string) => ({ url, html: '<p>Research group</p>' }),
    now: new Date('2026-11-04T08:00:00.000Z'),
    onProgress(event) {
      assert.ok(data.runs.size > 0, 'run claim must precede transient progress');
      events.push(event);
    },
  });
  assert.equal(result.state, 'completed');
  assert.deepEqual(events.map(({ state, stage }) => `${state}:${stage}`), [
    'running:starting', 'running:searching', 'running:saving_candidates', 'running:persisting_checks', 'completed:completed',
  ]);
  assert.ok(events.every(({ jobId }) => /^discovery_[A-Za-z0-9_-]{1,64}$/.test(jobId)));
  assert.ok(events.every(({ total }) => total !== undefined && [1, DISCOVERY_LIMITS.searchesPerRun, DISCOVERY_LIMITS.inspectionsPerRun].includes(total)));
  assert.ok(events.every(({ completed, total }) => completed === undefined || (total !== undefined && completed <= total)));
});

function seededRun(id: string, startedAt: string, searches: number): DiscoveryRun {
  return { id, scheduledFor: startedAt, startedAt, state: 'completed',
    counts: { searches, results: 0, saved: 0, duplicates: 0, rejections: 0, fetchFailures: 0, inspected: 0, inspectionFailures: 0 } };
}

test('the daily search budget counts only runs started on the schedule-local day', () => {
  const runs = [
    seededRun('today-morning', '2026-11-04T07:05:00.000Z', 3),
    seededRun('today-later', '2026-11-04T08:30:00.000Z', 2),
    seededRun('yesterday', '2026-11-03T08:30:00.000Z', 9),
    seededRun('legacy-without-timestamp', '', 4),
  ];
  assert.equal(searchesUsedOnDay(DEFAULT_DISCOVERY_SCHEDULE, runs, new Date('2026-11-04T12:00:00.000Z')), 5);
});

test('a spent daily search budget stops the due run before any provider request', async () => {
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE, countries: ['Japan'] });
  data.runs.set('today', seededRun('today', '2026-11-04T07:30:00.000Z', MAX_DAILY_SEARCHES));
  let searches = 0;
  const result = await runAutomaticDiscovery({
    repositories: data.repositories, configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: { Japan: 'JP' },
    provider: { async search() { searches += 1; return []; } },
    fetchPage: async (url) => ({ url, html: '' }),
    now: new Date('2026-11-04T08:00:00.000Z'),
  });
  assert.equal(result.state, 'budget_exhausted');
  assert.equal('searchesUsedToday' in result ? result.searchesUsedToday : -1, MAX_DAILY_SEARCHES);
  assert.equal(searches, 0);
  assert.equal(data.runs.has('discovery:2026-11-04T09:00[Africa/Lagos]'), false, 'an unbudgeted slot must stay unclaimed');
});

test('a partially spent daily budget limits a sweep batch to its remaining searches', async () => {
  const countries = ['Belgium', 'Canada', 'Japan'];
  const savedProfile = { ...profile, applicant: { ...profile.applicant, target: { ...profile.applicant.target, countries } } };
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE, sweepOnce: true, countries }, savedProfile);
  data.runs.set('today', seededRun('today', '2026-11-04T07:30:00.000Z', MAX_DAILY_SEARCHES - 1));
  const searched: string[] = [];
  const result = await runAutomaticDiscovery({
    repositories: data.repositories, configuredCountries: countries, verifiedCountries: countries,
    officialHostsByRegion: Object.fromEntries(countries.map((country) => [country, [...OFFICIAL_HOSTS_BY_REGION[country as keyof typeof OFFICIAL_HOSTS_BY_REGION]]])),
    countryCodesByRegion: { Belgium: 'BE', Canada: 'CA', Japan: 'JP' },
    provider: { async search(_query: string, options?: { region?: string }) { searched.push(options?.region ?? ''); return []; } },
    fetchPage: async (url) => ({ url, html: '' }),
    now: new Date('2026-11-04T08:00:00.000Z'),
  });
  assert.equal(result.state, 'completed');
  assert.deepEqual('countries' in result ? result.countries : [], countries, 'the slot batch is still claimed once');
  assert.deepEqual(searched, ['Belgium'], 'only the single remaining search request is allowed');
  assert.equal('countryOutcomes' in result ? result.countryOutcomes?.length : 0, 1);
  assert.equal(result.counts.searches, 1);
  assert.deepEqual(data.schedule.countries, ['Canada', 'Japan'], 'unsearched countries stay queued for the next slot');
});

test('an enabled schedule with no country selection rotates through configured verified countries', async () => {
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE });
  const searched: string[] = [];
  const result = await runAutomaticDiscovery({
    repositories: data.repositories, configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: { Japan: 'JP' },
    provider: { async search(_query: string, options?: { region?: string }) { searched.push(options?.region ?? ''); return []; } },
    fetchPage: async (url) => ({ url, html: '' }),
    now: new Date('2026-11-04T08:00:00.000Z'),
  });
  assert.equal(result.state, 'completed');
  assert.deepEqual(searched, ['Japan']);
});

test('manual discovery defaults to allowlist, records mode and shares the daily limit with scheduled runs', async () => {
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE, mode: 'open-web' });
  const queries: string[] = [];
  const now = new Date('2026-11-04T08:00:00.000Z');
  data.runs.set('today', seededRun('today', now.toISOString(), MAX_DAILY_SEARCHES - 3));
  const input = {
    repositories: data.repositories, configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: {},
    provider: { async search(query: string) { queries.push(query); return []; } },
    fetchPage: async (url: string) => ({ url, html: '' }), now,
  };
  assert.equal((await runManualDiscovery(input, 'Japan')).state, 'completed');
  assert.equal((await runAutomaticDiscovery(input)).state, 'completed');
  assert.equal((await runManualDiscovery({ ...input, mode: 'hybrid' }, 'Japan')).counts.searches, 1);
  assert.equal((await runManualDiscovery({ ...input, mode: 'open-web' }, 'Japan')).state, 'budget_exhausted');
  assert.deepEqual(queries.map((query) => query.includes('site:')), [true, false, true]);
  assert.deepEqual([...data.runs.values()].slice(1).map((run) => [run.trigger, run.mode]),
    [['manual', 'allowlist'], ['scheduled', 'open-web'], ['manual', 'hybrid']]);
});

test('hybrid country sweep spends five searches total and counts each search only once', async () => {
  const countries = ['Belgium', 'Canada', 'Japan', 'Portugal'];
  const savedProfile = { ...profile, applicant: { ...profile.applicant, target: { ...profile.applicant.target, countries } } };
  const data = fakeRepos([], { ...DEFAULT_DISCOVERY_SCHEDULE, sweepOnce: true, countries }, savedProfile);
  const queries: string[] = [];
  const now = new Date('2026-11-04T08:00:00.000Z');
  const result = await runAutomaticDiscovery({
    repositories: data.repositories, configuredCountries: countries, verifiedCountries: countries, mode: 'hybrid',
    officialHostsByRegion: Object.fromEntries(countries.map((country) => [country, [...OFFICIAL_HOSTS_BY_REGION[country as keyof typeof OFFICIAL_HOSTS_BY_REGION]]])),
    countryCodesByRegion: {}, now,
    provider: { async search(query) { queries.push(query); return []; } },
    fetchPage: async (url) => ({ url, html: '' }),
  });
  assert.equal(result.state, 'completed');
  assert.deepEqual(queries.map((query) => query.includes('site:')), [true, false, true, false, true]);
  assert.ok([...data.runs.values()].every((run) => run.mode === 'hybrid'));
  assert.equal(searchesUsedOnDay(DEFAULT_DISCOVERY_SCHEDULE, [...data.runs.values()], now), DISCOVERY_LIMITS.searchesPerRun);
  assert.deepEqual(data.schedule.countries, ['Portugal']);
});

test('scheduled open discovery stores unverified profiles without confirmation, approval, or a second fetch', async () => {
  const leads: ProfessorCandidate[] = [];
  const data = fakeRepos(leads, { ...DEFAULT_DISCOVERY_SCHEDULE, mode: 'open-web' });
  const calls: boolean[] = [];
  let promotions = 0;
  const result = await runAutomaticDiscovery({
    repositories: {
      ...data.repositories,
      candidates: { async list() { return [...leads]; }, async save(lead) { leads.push(lead); } },
      confirmedProfessors: { async upsert() { promotions += 1; return 'inserted'; } },
    },
    configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: {},
    provider: { async search() { return [{ title: 'Professor page', url: 'https://faculty.example.org/people/ada', excerpt: 'Research profile.' }]; } },
    fetchPage: async (url, _hosts, openWeb) => {
      calls.push(Boolean(openWeb));
      return { url, html: '<h1>Dr Ada Lovelace</h1><p>Professor of Computing.</p><p>Dr Ada Lovelace researches distributed systems and network security for resilient systems.</p>' };
    },
    now: new Date('2026-11-04T08:00:00.000Z'),
  });
  assert.equal(result.state, 'completed');
  assert.equal(result.counts.saved, 1);
  assert.equal(leads[0]?.evidenceStatus, 'unverified-host');
  assert.equal(leads[0]?.approvedForSending, false);
  assert.equal(leads[0]?.status, 'needs-evidence');
  assert.equal(promotions, 0);
  assert.deepEqual(calls, [true]);
  assert.equal(data.checks.size, 0);
});

function workerFixture(countries: string[], schedule: DiscoverySchedule) {
  const savedProfile = structuredClone(profile);
  savedProfile.applicant.target.countries = countries;
  const leads: ProfessorCandidate[] = [];
  const data = fakeRepos(leads, schedule, savedProfile);
  const queries: string[] = [];
  const input: Parameters<typeof runAutomaticDiscovery>[0] = {
    repositories: {
      ...data.repositories,
      candidates: { async list() { return [...leads]; }, async save(lead) { leads.push(lead); } },
    },
    configuredCountries: countries,
    verifiedCountries: countries.filter((country) => country === 'Japan'),
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] },
    countryCodesByRegion: {},
    provider: { async search(query) { queries.push(query); return []; } },
    fetchPage: async () => assert.fail('Unexpected page fetch'),
    now: new Date('2026-11-04T08:00:00.000Z'),
  };
  return { input, data, queries, leads, savedProfile };
}

for (const mode of ['open-web', 'hybrid'] as const) {
  test(`scheduled ${mode} deduplicates hostless results from one unrestricted search and gates outreach`, async () => {
    const { input, data, queries, leads, savedProfile } = workerFixture(['Monaco', 'Japan'], { ...DEFAULT_DISCOVERY_SCHEDULE, mode });
    const source = { title: 'Professor profile', url: 'https://faculty.example.org/people/ada', excerpt: 'Research profile.' };
    const quote = 'Dr Ada Lovelace researches distributed systems and network security for resilient systems.';
    input.provider.search = async (query) => {
      queries.push(query);
      return [source, { ...source, url: source.url + '#research' }];
    };
    const fetched: string[] = [];
    input.fetchPage = async (url, hosts, openWeb) => {
      assert.equal(openWeb, true);
      assert.deepEqual(hosts, []);
      fetched.push(url);
      return { url, html: `<h1>Dr Ada Lovelace</h1><p>Professor of Computing.</p><p>${quote}</p>` };
    };
    const result = await runAutomaticDiscovery(input);
    assert.equal(result.state, 'completed');
    assert.equal(queries.length, 1);
    assert.match(queries[0]!, /Monaco/);
    assert.doesNotMatch(queries[0]!, /site:/i);
    assert.deepEqual(fetched, [source.url]);
    assert.equal(result.counts.searches, 1);
    assert.equal(result.counts.duplicates, 1);
    assert.equal(result.counts.saved, 1);
    const [run] = data.runs.values();
    assert.equal(run?.country, 'Monaco');
    assert.equal(run.mode, mode);
    assert.equal(run.hostless, true);
    assert.equal(leads.length, 1);
    const lead = leads[0]!;
    assert.equal(lead.searchRegion, 'Monaco');
    assert.equal(lead.country, '');
    assert.equal(lead.institution, '');
    assert.equal(lead.evidenceStatus, 'unverified-host');
    assert.equal(lead.status, 'needs-evidence');
    assert.equal(lead.approvedForSending, false);
    assert.throws(() => createOutreachDraft({ candidate: lead, profile: savedProfile, researchSourceUrl: source.url, researchExcerpt: quote }), /unverified host/);
    assert.throws(() => approveCandidateForQueue(lead, []), /ready-for-review/);
    assert.match(candidateReadinessIssue({ ...lead, status: 'approved', approvedForSending: true }) ?? '', /unverified host/);
  });
}

test('allowlist rotation skips a hostless country and fails safely with only hostless countries', async () => {
  const mixed = workerFixture(['Monaco', 'Japan'], DEFAULT_DISCOVERY_SCHEDULE);
  assert.equal((await runAutomaticDiscovery(mixed.input)).state, 'completed');
  assert.equal(mixed.queries.length, 1);
  assert.match(mixed.queries[0]!, /site:.*Japan/);
  const [run] = mixed.data.runs.values();
  assert.equal(run?.mode, 'allowlist');
  assert.equal(run.hostless, false);
  const only = workerFixture(['Monaco'], DEFAULT_DISCOVERY_SCHEDULE);
  const result = await runAutomaticDiscovery(only.input);
  assert.equal(result.state, 'failed');
  assert.equal('failureCode' in result && result.failureCode, 'no_verified_country');
  assert.deepEqual(only.queries, []);
});

test('open-web sweep stays enabled after the only hostless country and records its mode and coverage', async () => {
  const { input, data, queries } = workerFixture(['Monaco'], { ...DEFAULT_DISCOVERY_SCHEDULE, mode: 'open-web', sweepOnce: true });
  const result = await runAutomaticDiscovery(input);
  assert.equal(result.state, 'completed');
  assert.equal(queries.length, 1);
  assert.match(queries[0]!, /Monaco/);
  assert.doesNotMatch(queries[0]!, /site:/i);
  const batch = [...data.runs.values()].find((run) => run.runKind === 'batch');
  const outcome = batch?.countryOutcomes?.[0];
  assert.equal(outcome?.country, 'Monaco');
  assert.equal(outcome.mode, 'open-web');
  assert.equal(outcome.hostless, true);
  assert.equal(data.schedule.enabled, true);
  assert.equal(data.schedule.paused, false);
});

test('an empty configured profile still pauses an open-web sweep without spending a search', async () => {
  const { input, data, queries } = workerFixture([], { ...DEFAULT_DISCOVERY_SCHEDULE, mode: 'open-web', sweepOnce: true, countries: ['Monaco'] });
  assert.equal((await runAutomaticDiscovery(input)).state, 'paused');
  assert.equal(data.schedule.enabled, false);
  assert.equal(data.schedule.paused, true);
  assert.deepEqual(data.schedule.countries, []);
  assert.deepEqual(queries, []);
});

test('manual search records a matching exact-host professor for review without approval', async () => {
  const data = fakeRepos([], DEFAULT_DISCOVERY_SCHEDULE);
  const url = 'https://www.kurims.kyoto-u.ac.jp/people/ada';
  const results: string[] = [];
  const run = await runManualDiscovery({
    repositories: { ...data.repositories, confirmedProfessors: { async upsert(value) {
      results.push(value.officialProfileUrl);
      assert.equal(value.localOwnerDecision, 'pending');
      assert.equal(value.approved, false);
      return 'inserted';
    } } },
    configuredCountries: ['Japan'], verifiedCountries: ['Japan'],
    officialHostsByRegion: { Japan: [...OFFICIAL_HOSTS_BY_REGION.Japan] }, countryCodesByRegion: {},
    provider: { async search() { return [{ title: 'Professor profile', url, excerpt: 'Research profile.' }]; } },
    async fetchPage() {
      return { url, html: '<h1>Dr Ada Lovelace</h1><p>Professor of Computing.</p><p>Dr Ada Lovelace researches distributed systems and network security for resilient systems.</p>' };
    },
  }, 'Japan');
  assert.deepEqual(results, [url]);
  assert.equal(run.counts.professorsSaved, 1);
});

test('manual and scheduled searches count each fallback and stop when the daily reservation fails', async () => {
  for (const manual of [true, false]) {
    for (const available of [1, 2]) {
      const { input } = workerFixture(['Japan'], { ...DEFAULT_DISCOVERY_SCHEDULE, enabled: true, paused: false });
      const calls: string[] = [];
      let reserved = 0;
      input.repositories.schedule.reserveSearch = async () => ++reserved <= available;
      input.provider = new SearchWithBackup({
        async search() { calls.push('gemini'); return []; },
      }, {
        async search() { calls.push('brave'); return []; },
      });
      const run = manual ? await runManualDiscovery(input, 'Japan') : await runAutomaticDiscovery(input);
      assert.deepEqual(calls, ['gemini', 'brave'].slice(0, available));
      assert.equal(run.counts.searches, available);
    }
  }
});

test('manual search retains the Gemini failure even if Brave completes the run', async () => {
  const { input, data } = workerFixture(['Japan'], DEFAULT_DISCOVERY_SCHEDULE);
  input.provider = new SearchWithBackup({
    async search() { throw failureForHttpStatus(404); },
  }, { async search() { return []; } });
  const run = await runManualDiscovery(input, 'Japan');
  assert.ok('id' in run && run.id);
  assert.equal(run.state, 'completed');
  assert.deepEqual(data.runs.get(run.id)?.searchNotices, ['model', 'backup']);
});
