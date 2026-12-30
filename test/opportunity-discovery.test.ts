import { sanitizeOpportunityDiscoveryRun } from '../src/domain/opportunity-discovery.ts';
import { GeminiSearchError } from '../src/infrastructure/gemini-search-provider.ts';
import { SearchWithBackup } from '../src/infrastructure/search-provider.ts';
import { opportunityElapsed, opportunityRunSummary } from '../src/web/opportunity-run-summary.ts';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseApplicantProfile } from '../src/domain/applicant-profile.ts';
import { runOpportunityDiscovery } from '../src/application/opportunity-discovery.ts';
import type { OpportunityDiscoveryRun } from '../src/domain/opportunity-discovery.ts';
import type { SearchProvider } from '../src/infrastructure/brave-search-provider.ts';

const profile = parseApplicantProfile(JSON.parse(await readFile(new URL('../private.profile.example.json', import.meta.url), 'utf8')));
profile.applicant.target.countries = ['Belgium'];
profile.applicant.target.researchInterests = ['distributed systems', 'privacy'];

function harness(provider: SearchProvider) {
  let claimed: OpportunityDiscoveryRun | undefined;
  let writes = 0;
  const records: unknown[] = [];
  const repositories = {
    discoverySchedule: {
      async get() { return undefined; },
      async acquireManualSearch(_token: string) { return true; },
      async releaseManualSearch(_token: string) {},
      async reserveSearch(_day: string, _used: number, _limit: number) { return true; },
    },
    discoveryRuns: { async list() { return []; } },
    opportunityDiscoveryRuns: {
      async claim(run: OpportunityDiscoveryRun) { if (claimed) return false; claimed = structuredClone(run); return true; },
      async recordProgress(run: OpportunityDiscoveryRun) { claimed = structuredClone(run); },
      async recordSource() {},
      async finish(run: OpportunityDiscoveryRun) { claimed = structuredClone(run); return true; },
    },
    opportunities: { async saveDiscovered(program: unknown) { records.push(program); writes++; return { id: `saved-${writes}`, duplicate: false }; } },
  };
  return { repositories, records, get run() { return claimed; } };
}

test('opportunity discovery uses official source pages, matches any saved interest, and stores only bounded history', async () => {
  let requests = 0;
  const provider: SearchProvider = {
    async search(query) { requests++; assert.match(query, /site:eng\.kuleuven\.be/); assert.match(query, /distributed systems/); return [{ title: 'provider title', url: 'https://eng.kuleuven.be/programmes/systems', excerpt: 'private provider response' }]; },
  };
  const fixture = harness(provider);
  const result = await runOpportunityDiscovery({
    repositories: fixture.repositories, profile, provider, requestId: '11111111-1111-4111-8111-111111111111',
    now: () => new Date('2026-11-11T09:00:00Z'),
    fetchPage: async () => ({ url: 'https://eng.kuleuven.be/programmes/systems', html: '<html><title>Systems MSc | KU Leuven</title><h1>Systems MSc</h1><p>Research explores distributed systems. Deadline and funding are not stated.</p></html>' }),
  });
  assert.equal(requests, 4);
  assert.match(opportunityRunSummary(result), /Saved for review: 1/);
  assert.equal(opportunityElapsed(result), ' · 0 ms');
  assert.equal(result.counts.saved, 1);
  assert.equal(fixture.records.length, 1);
  const saved = fixture.records[0] as Record<string, unknown>;
  assert.equal(saved.name, 'Systems MSc');
  assert.equal(saved.type, 'msc_program');
  assert.equal((saved.sourceEvidence as { verification: string }).verification, 'unreviewed');
  assert.equal(saved.eligibilityStatus, 'unclear');
  assert.equal(saved.degree, 'MSc');
  assert.equal(saved.field, undefined);
  assert.equal(saved.reviewStatus, 'pending');
  assert.equal(saved.fundingDetails, undefined);
  assert.equal(saved.deadline, undefined);
  assert.equal(result.sources[0]?.counts.interestMatches, 1);
  assert.equal(JSON.stringify(result).includes('distributed systems'), false);
  assert.equal(JSON.stringify(result).includes('private provider response'), false);
  assert.equal(JSON.stringify(result).includes('https://eng.kuleuven.be/programmes/systems'), false);
});

test('opportunity discovery rejects unverified hosts and does not retry a failed provider request', async () => {
  let requests = 0;
  let fetches = 0;
  const provider: SearchProvider = { async search() { requests++; throw new Error('secret token and raw provider payload'); } };
  const fixture = harness(provider);
  const result = await runOpportunityDiscovery({
    repositories: fixture.repositories, profile, provider, requestId: '22222222-2222-4222-8222-222222222222',
    now: () => new Date('2026-11-11T09:00:00Z'), fetchPage: async () => { fetches++; throw new Error('must not fetch'); },
  });
  assert.equal(requests, 4);
  assert.equal(fetches, 0);
  assert.equal(result.counts.failures, 4);
  assert.equal(result.state, 'failed');
  assert.equal(opportunityRunSummary(result), 'The search service failed. Try again later.');
  assert.equal(JSON.stringify(result).includes('secret token'), false);
  assert.equal(JSON.stringify(result).includes('raw provider payload'), false);
});

test('repeated request ID is claimed once and performs no second provider request', async () => {
  let requests = 0;
  const provider: SearchProvider = { async search() { requests++; return []; } };
  const fixture = harness(provider);
  const input = { repositories: fixture.repositories, profile, provider, requestId: '33333333-3333-4333-8333-333333333333' };
  await runOpportunityDiscovery(input);
  const callsAfterFirst = requests;
  const duplicate = await runOpportunityDiscovery(input);
  assert.equal(requests, callsAfterFirst);
  assert.equal(duplicate.state, 'running');
});

test('already-saved official source is recorded as a duplicate instead of another saved opportunity', async () => {
  const provider: SearchProvider = { async search() { return [{ title: 'untrusted title', url: 'https://eng.kuleuven.be/programmes/systems', excerpt: 'ignored provider excerpt' }]; } };
  const fixture = harness(provider);
  (fixture.repositories.opportunities as { saveDiscovered(program: unknown): Promise<{ id: string; duplicate: boolean; reason?: 'source' | 'identity' }> }).saveDiscovered = async () => ({ id: 'existing-program', duplicate: true, reason: 'source' });
  const result = await runOpportunityDiscovery({
    repositories: fixture.repositories, profile, provider, requestId: '44444444-4444-4444-8444-444444444444',
    now: () => new Date('2026-11-11T09:00:00Z'),
    fetchPage: async () => ({ url: 'https://eng.kuleuven.be/programmes/systems', html: '<h1>Systems MSc</h1><p>Research explores distributed systems.</p>' }),
  });
  assert.match(opportunityRunSummary(result), /already in your library/);
  assert.equal(result.counts.duplicates, 1);
  assert.equal(result.counts.saved, 0);
  assert.equal(fixture.records.length, 0);
  assert.ok(result.sources[0]?.stopReasons.includes('duplicate_source'));
});

test('university search identifies only MSc pages and attributes the exact reviewed host', async () => {
  const provider: SearchProvider = { async search() {
    return [{ title: 'Graduate', url: 'https://www.ugent.be/systems', excerpt: 'Graduate research' }];
  } };
  const fixture = harness(provider);
  await runOpportunityDiscovery({
    repositories: fixture.repositories, profile, provider,
    requestId: '99999999-9999-4999-8999-999999999999',
    fetchPage: async (url) => ({ url, html: '<h1>MSc Computer Science</h1><p>Research explores distributed systems.</p>' }),
  });
  assert.equal((fixture.records[0] as { institution: string }).institution, 'Ghent University');
  const other = harness(provider);
  await runOpportunityDiscovery({
    repositories: other.repositories, profile, provider,
    requestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    fetchPage: async (url) => ({ url, html: '<h1>Undergraduate courses</h1><p>Research explores distributed systems.</p>' }),
  });
  assert.equal(other.records.length, 0);
});

test('opportunity lookup validates country and stops at the shared budget with both scholarship providers retained', async () => {
  let calls = 0;
  const provider = { async search() { calls++; return []; } };
  const fixture = harness(provider);
  const { repositories } = fixture;
  let available = 3;
  let released = false;
  repositories.discoverySchedule.reserveSearch = async () => available-- > 0;
  repositories.discoverySchedule.releaseManualSearch = async () => { released = true; };
  const input = { repositories, provider, profile, requestId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
  await assert.rejects(runOpportunityDiscovery({ ...input, country: 'Not configured' }), /configured country/);
  assert.equal(calls, 0);
  const result = await runOpportunityDiscovery({ ...input, country: 'Belgium' });
  assert.equal(calls, 3);
  assert.equal(result.state, 'partial');
  assert.ok(result.stopReasons.includes('budget_exhausted'));
  assert.match(opportunityRunSummary(result), /daily search budget/);
  assert.equal(result.sources.filter(source => source.source === 'scholarship').length, 2);
  assert.ok(released);
});

test('how-to-apply text is dated unreviewed evidence from the fetched page, never the search result', async () => {
  const provider = { async search() { return [{ title: '', excerpt: 'Apply online via fake source.', url: 'https://www.ugent.be/msc' }]; } };
  const fixture = harness(provider);
  await runOpportunityDiscovery({
    repositories: fixture.repositories, provider, profile, requestId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    now: () => new Date('2027-01-01T01:00:00Z'),
    fetchPage: async url => ({ url, html: '<h1>MSc Computing</h1><p>Study distributed systems. Apply online via the admissions portal.</p>' }),
  });
  const text = 'Apply online via the admissions portal.';
  assert.deepEqual((fixture.records[0] as Record<string, unknown>).applicationInstructions, {
    summary: text, evidence: { sourceUrl: 'https://www.ugent.be/msc', checkedAt: '2027-01-01T01:00:00.000Z', excerpt: text, uncertainty: '', verification: 'unreviewed' },
  });
});

test('a successful empty opportunity search is distinct from partial provider failure', async () => {
  let requests = 0;
  const provider: SearchProvider = { async search() {
    if (++requests === 5) throw new Error('private upstream content');
    return [];
  } };
  const run = () => runOpportunityDiscovery({
    repositories: harness(provider).repositories, provider, profile, requestId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  });
  assert.match(opportunityRunSummary(await run()), /No results came back/);
  assert.equal(opportunityRunSummary(await run()), 'Some searches failed. Try again later.');
});

test('funding and program fallback requires a second reservation and never exceeds the daily limit', async () => {
  for (const available of [1, 2]) {
    let reservations = 0;
    const calls: string[] = [];
    const provider = new SearchWithBackup({
      async search() { calls.push('gemini'); throw new Error('sensitive upstream message'); },
    }, {
      async search() { calls.push('brave'); return []; },
    });
    const { repositories } = harness(provider);
    repositories.discoverySchedule.reserveSearch = async () => ++reservations <= available;
    const run = await runOpportunityDiscovery({ repositories, provider, profile,
      requestId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' });
    assert.deepEqual(calls, ['gemini', 'brave'].slice(0, available));
    assert.equal(run.counts.searches, available);
    assert.equal(run.sources[0]?.counts.searches, available);
    assert.ok(run.stopReasons.includes('budget_exhausted'));
    assert.doesNotMatch(JSON.stringify(run), /sensitive/);
  }
});

test('program history retains only distinct safe notices when both providers fail', async () => {
  const provider = new SearchWithBackup(
    { async search() { throw new GeminiSearchError(403, 'billing'); } },
    { async search() { throw new Error('private upstream response'); } });
  const run = await runOpportunityDiscovery({ repositories: harness(provider).repositories,
    provider, profile, requestId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' });
  assert.deepEqual(run.searchNotices, ['billing', 'backup_failed']);
  const restored = sanitizeOpportunityDiscoveryRun(JSON.parse(JSON.stringify({
    ...run, searchNotices: [...run.searchNotices, 'private upstream response', 'constructor'],
  })));
  assert.deepEqual(restored.searchNotices, run.searchNotices);
  assert.match(opportunityRunSummary(restored), /billing problem.*Brave backup also failed/);
});

test('Gemini web discovery uses profile topics without host filters and keeps unfamiliar sources uncertain', async () => {
  const queries: string[] = [];
  const provider: SearchProvider = { async search(query) {
    queries.push(query);
    return [{ title: 'Result', excerpt: 'snippet', url: 'https://campus.example.edu/msc' },
      { title: 'Private', excerpt: 'snippet', url: 'https://127.0.0.1/admin' }];
  } };
  const { repositories, records } = harness(provider);
  const privateProfile = structuredClone(profile);
  privateProfile.applicant.academicBackground = {
    researchExperience: 'private-method', publications: 'private-title',
    residenceCountry: 'private-location', studyFormat: 'coursework',
  };
  const run = await runOpportunityDiscovery({ repositories, provider, profile: privateProfile, web: true,
    requestId: 'cccccccc-cccc-4ccc-bccc-cccccccccccc',
    async fetchPage(url) {
      assert.equal(url, 'https://campus.example.edu/msc');
      return { url, html: '<h1>MSc Computing</h1><p>Distributed systems in Belgium. Apply online at the university portal.</p>' };
    },
  });
  assert.equal(queries.length, 3);
  for (const query of queries) {
    assert.match(query, /Belgium.*distributed systems/);
    assert.doesNotMatch(query, /site:|ugent|daad|private-|coursework/i);
  }
  assert.equal(run.counts.saved, 1);
  assert.match(JSON.stringify(records), /Unverified web source/);
});
