import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { UsageLimitError, type UsageMeter } from '../src/infrastructure/usage.ts';
import { createSearchProvider } from '../src/infrastructure/search-provider.ts';
import { createExtractionGenerator, extractPage } from '../src/application/structured-extraction.ts';
import { searchGuidance, type SearchNotice } from '../src/domain/search-notices.ts';
import { draft, source } from './extraction-fixture.ts';

function configure(t: TestContext) {
  const original = process.env;
  process.env = { NODE_ENV: 'test', GEMINI_SEARCH_API_KEY: 'fixture', GEMINI_SEARCH_MODEL: 'gemini-test' };
  t.after(() => { process.env = original; });
}

function fixtureMeter(limit = Infinity) {
  const reservations: string[] = [];
  const reports: unknown[] = [];
  const meter: UsageMeter = {
    async measure(kind, model, operation) {
      if (reservations.length >= limit) throw new UsageLimitError();
      reservations.push(kind + '/' + model);
      return operation(metadata => reports.push(metadata));
    },
  };
  return { meter, reservations, reports };
}

test('account search meters generation only and retains the number of grounding queries without their text', async t => {
  configure(t);
  const { meter, reservations, reports } = fixtureMeter();
  const usageMetadata = { promptTokenCount: 12, candidatesTokenCount: 4, totalTokenCount: 16 };
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    assert.deepEqual(reservations, ['search/gemini-test']);
    if (++calls === 2) return new Response(null, { status: 302, headers: { location: 'https://example.edu/course' } });
    return Response.json({ usageMetadata, candidates: [{ groundingMetadata: {
      webSearchQueries: ['private term', 'another term'],
      groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/link', title: 'MSc' } }],
    } }] });
  });
  const provider = createSearchProvider(meter);
  await assert.rejects(provider.search(''));
  assert.deepEqual(reservations, []);
  assert.equal((await provider.search('private topic'))[0]?.url, 'https://example.edu/course');
  assert.equal(calls, 2);
  assert.deepEqual(reports, [{ ...usageMetadata, groundingQueries: 2 }]);
});

test('meter reports usage even when a Gemini candidate fails validation', async t => {
  configure(t);
  const { meter, reports } = fixtureMeter();
  t.mock.method(globalThis, 'fetch', async () => Response.json({ usageMetadata: { totalTokenCount: 21 } }));
  await assert.rejects(createSearchProvider(meter).search('example'));
  assert.deepEqual(reports, [{ totalTokenCount: 21 }]);
});

test('account search refuses missing metering or a denied reservation without dispatching', async t => {
  configure(t);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; throw new Error('unexpected request'); });
  await assert.rejects(createSearchProvider().search('fixture'));
  const searchNotices: SearchNotice[] = [];
  await assert.rejects(createSearchProvider(fixtureMeter(0).meter).search('example', {
    onNotice: code => searchNotices.push(code),
  }), UsageLimitError);
  assert.equal(calls, 0);
  assert.deepEqual(searchNotices, ['usage_limit']);
  assert.match(searchGuidance({ searchNotices }), /spending limit/);
});

test('each extraction attempt reserves separately, reports its own tokens and can be blocked before retry', async t => {
  configure(t);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return Response.json({ usageMetadata: { totalTokenCount: calls },
      candidates: [{ content: { parts: [{ text: calls === 2 ? JSON.stringify(draft) : 'invalid' }] } }] });
  });
  const first = fixtureMeter();
  assert.ok(await extractPage(source, createExtractionGenerator(first.meter)));
  assert.deepEqual(first.reservations, ['extraction/gemini-test', 'extraction/gemini-test']);
  assert.deepEqual(first.reports, [{ totalTokenCount: 1 }, { totalTokenCount: 2 }]);
  const second = fixtureMeter(1);
  await assert.rejects(extractPage(source, createExtractionGenerator(second.meter)), UsageLimitError);
  assert.equal(calls, 3);
  assert.deepEqual(second.reports, [{ totalTokenCount: 3 }]);
});

test('scheduler charges both ordinary and opt-in opportunity searches to the current account', async t => {
  const { runDiscoverySchedulerCycle } = await import('../src/interfaces/discovery-scheduler.ts');
  configure(t);
  let dispatches = 0;
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    candidates: [{ finishReason: 'STOP' }], usageMetadata: { totalTokenCount: ++dispatches },
  }));
  const users = [fixtureMeter(), fixtureMeter()];
  const result = await runDiscoverySchedulerCycle({
    async *listVerifiedUserIds() { yield '0'; yield '1'; },
    async connectUser(id) {
      return { repositories: {
        usage: users[Number(id)]!.meter,
        profiles: { async get() { return { applicant: { target: { countries: ['Japan'] } } }; } },
        schedulerHeartbeat: { async updateSchedulerHeartbeat() {} },
        discoverySchedule: { async get() { return { enabled: true, researchOpportunities: true, countries: [] }; } },
      }, async close() {} } as never;
    },
    async discover({ provider }) {
      await provider.search('professors');
      return { state: 'completed', trigger: 'scheduled', runKind: 'country', country: 'Japan', id: 'slot' } as never;
    },
    async research({ provider }) {
      await provider.search('opportunities');
      return {} as never;
    },
  });
  assert.deepEqual(result, { processed: 2, failed: 0 });
  assert.deepEqual(users.map(user => user.reports), [
    [{ totalTokenCount: 1 }, { totalTokenCount: 2 }],
    [{ totalTokenCount: 3 }, { totalTokenCount: 4 }],
  ]);
});
