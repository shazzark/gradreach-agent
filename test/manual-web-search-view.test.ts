import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { manualSearchDisabledReason } from '../src/web/manual-web-search-view.ts';

test('manual web search enables valid selections and explains disabled searches', () => {
  const valid = { countries: ['Canada'], verifiedCountries: ['Canada'], country: 'Canada', providerConfigured: true, mode: 'allowlist', active: false };
  assert.equal(manualSearchDisabledReason(valid), '');
  assert.match(manualSearchDisabledReason({ ...valid, countries: [] }), /profile/);
  assert.match(manualSearchDisabledReason({ ...valid, providerConfigured: false }), /SEARCH_PROVIDER_API_KEY/);
  assert.match(manualSearchDisabledReason({ ...valid, country: '' }), /Select/);
  assert.match(manualSearchDisabledReason({ ...valid, active: true }), /already running/);
  assert.match(manualSearchDisabledReason({ ...valid, verifiedCountries: [] }), /no reviewed official host/);
  assert.equal(manualSearchDisabledReason({ ...valid, verifiedCountries: [], mode: 'open-web' }), '');
  assert.equal(manualSearchDisabledReason({ ...valid, verifiedCountries: [], mode: 'hybrid' }), '');
});

test('manual search UI provides a labeled control and run detail navigation', async () => {
  const source = await readFile(new URL('../src/web/manual-web-search.tsx', import.meta.url), 'utf8');
  assert.match(source, /Start Web Search Now/);
  assert.match(source, /View Search Details/);
  assert.match(source, /\/discovery\/runs\/\$\{encodeURIComponent\(run.id\)\}/);
  assert.match(source, /disabled=\{Boolean\(reason\)\}/);
});
