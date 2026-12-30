import assert from 'node:assert/strict';
import test from 'node:test';
import { createSearchProvider, searchConfigured, SearchWithBackup } from '../src/infrastructure/search-provider.ts';

test('search credentials are resolved per call and isolated from the draft key', () => {
  const original = process.env;
  try {
    process.env = { NODE_ENV: 'test', LLM_PROVIDER_API_KEY: 'draft', GEMINI_SEARCH_API_KEY: ' ' };
    assert.equal(searchConfigured(), false);
    process.env.SEARCH_PROVIDER_API_KEY = 'backup';
    assert.equal(createSearchProvider().providerName, 'brave');
    process.env.GEMINI_SEARCH_API_KEY = 'primary';
    const both = createSearchProvider();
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
