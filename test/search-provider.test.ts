import { searchGuidance, type SearchNotice } from '../src/domain/search-notices.ts';
import { failureForHttpStatus } from '../src/infrastructure/sanitized-failure.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCliSearchProvider, createSearchProvider, searchConfigured, SearchWithBackup } from '../src/infrastructure/search-provider.ts';

test('search credentials are resolved per call and isolated from the draft key', () => {
  const original = process.env;
  try {
    process.env = { NODE_ENV: 'test', LLM_PROVIDER_API_KEY: 'draft', GEMINI_SEARCH_API_KEY: ' ' };
    assert.equal(searchConfigured(), false);
    process.env.SEARCH_PROVIDER_API_KEY = 'backup';
    assert.equal(searchConfigured(), false);
    assert.equal(createCliSearchProvider().providerName, 'brave');
    process.env.GEMINI_SEARCH_API_KEY = 'primary';
    assert.equal(createSearchProvider().providerName, 'gemini');
    const both = createCliSearchProvider();
    assert.ok(both instanceof SearchWithBackup);
    assert.equal(both.primary.providerName, 'gemini');
    assert.equal(both.backup.providerName, 'brave');
    delete process.env.SEARCH_PROVIDER_API_KEY;
    assert.equal(searchConfigured(), true);
    assert.equal(createSearchProvider().providerName, 'gemini');
  } finally {
    process.env = original;
  }
});

test('only missing usable citations trigger a reserved backup and both providers receive the same query', async () => {
  const result = { title: 'University', url: 'https://example.edu/', excerpt: 'Program' };
  const calls: string[] = [];
  const provider = new SearchWithBackup({ async search(q) { calls.push(q); return [result]; } },
    { async search(q, options) { assert.ok(options?.singleAttempt); calls.push(q); return []; } });
  const reserveFallback = async () => { calls.push('reserve'); return true; };
  assert.deepEqual(await provider.search('one', { reserveFallback }), [result]);
  assert.deepEqual(await provider.search('two', { acceptsUrl: () => false, reserveFallback }), []);
  assert.deepEqual(calls, ['one', 'two', 'reserve', 'two']);
});

test('generic provider failures never imply expired billing and blocked fallback is explicit', async () => {
  for (const [status, expected] of [[429, 'limited'], [403, 'access'], [400, 'request'], [503, 'unavailable']] as const) {
    const searchNotices: SearchNotice[] = [];
    const provider = new SearchWithBackup(
      { async search() { throw failureForHttpStatus(status); } },
      { async search() { assert.fail('no budget'); } });
    await assert.rejects(provider.search('fixture', {
      onNotice: code => searchNotices.push(code), reserveFallback: async () => false,
    }));
    assert.deepEqual(searchNotices, [expected, 'backup_blocked']);
    assert.doesNotMatch(searchGuidance({ searchNotices }), /billing|expired|subscription/i);
  }
});

test('a model display name instead of an API ID produces guidance without a network request', async () => {
  const original = process.env;
  try {
    process.env = { NODE_ENV: 'test', GEMINI_SEARCH_MODEL: '3.5', GEMINI_SEARCH_API_KEY: 'fixture' };
    const searchNotices: SearchNotice[] = [];
    await assert.rejects(createSearchProvider().search('fixture', { onNotice: code => searchNotices.push(code) }));
    assert.deepEqual(searchNotices, ['model']);
    assert.match(searchGuidance({ searchNotices }), /model ID/);
  } finally {
    process.env = original;
  }
});

test('DeepSeek discovery uses Brave for web, scheduled and CLI searches without falling through to Gemini', async t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = { NODE_ENV:'test', GRADREACH_AI_PROVIDER:'deepseek', DEEPSEEK_API_KEY:'chat',
    GEMINI_SEARCH_API_KEY:'legacy', SEARCH_PROVIDER_API_KEY:' ' };
  assert.equal(searchConfigured(), false);
  assert.equal(createCliSearchProvider().providerName, 'brave');
  process.env.SEARCH_PROVIDER_API_KEY = 'search';
  assert.equal(searchConfigured(), true);
  const actions: unknown[] = [];
  let limited = false;
  t.mock.method(globalThis, 'fetch', async (url: URL, init: RequestInit) => {
    assert.equal(url.origin, 'https://api.search.brave.com');
    assert.equal(new Headers(init.headers).get('X-Subscription-Token'), 'search');
    assert.equal(init.redirect, 'error');
    actions.push('fetch');
    if (limited) return Response.json({}, { status:429 });
    return Response.json({web:{results:[{title:'University',url:'https://example.edu/',description:'Research'}]}});
  });
  await assert.rejects(createSearchProvider().search('test'));
  const provider = createSearchProvider({
    async measure(kind, model, operation) {
      actions.push(kind + '/' + model);
      return operation(metadata => actions.push(metadata));
    }
  });
  assert.equal(provider.providerName, 'brave');
  assert.equal((await provider.search('test'))[0]?.provider, 'brave');
  assert.deepEqual(actions, ['search/brave-search','fetch',{promptTokenCount:0,candidatesTokenCount:0,groundingQueries:1}]);
  actions.length = 0;
  limited = true;
  await assert.rejects(provider.search('test', {onNotice:code => actions.push(code)}));
  assert.deepEqual(actions, ['search/brave-search','fetch','brave_limited']);
});
