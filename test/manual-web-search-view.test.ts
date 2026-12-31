import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { manualSearchDisabledReason } from '../src/web/manual-web-search-view.ts';

test('Gemini professor search accepts configured countries with a field or interest and explains missing prerequisites', () => {
  const valid = { countries: ['Example'], country: 'Example', providerConfigured: true, active: false, fields: ['Computing'], researchInterests: [] };
  assert.equal(manualSearchDisabledReason(valid), '');
  assert.equal(manualSearchDisabledReason({ ...valid, fields: [], researchInterests: ['Systems'] }), '');
  assert.match(manualSearchDisabledReason({ ...valid, fields: [' '] }), /field or research interest/);
  assert.match(manualSearchDisabledReason({ ...valid, countries: [] }), /profile/);
  assert.match(manualSearchDisabledReason({ ...valid, providerConfigured: false }), /Gemini search is unavailable/);
  assert.match(manualSearchDisabledReason({ ...valid, country: 'Other' }), /Select/);
  assert.match(manualSearchDisabledReason({ ...valid, active: true }), /already running/);
});

test('professor search uses one profile-based action with pending updates, history and result navigation', async () => {
  const source = await readFile(new URL('../src/web/manual-web-search.tsx', import.meta.url), 'utf8');
  const page = await readFile(new URL('../app/(owner)/discovery/page.tsx', import.meta.url), 'utf8');
  assert.match(source, /Find professors with Gemini/);
  assert.match(source, /startManualSearchAction\(form\)/);
  assert.match(source, /useSearchPending\(active\)/);
  assert.match(source, /disabled=\{Boolean\(reason\)\}/);
  assert.match(source, /name="region"/);
  assert.match(source, /href="\/profile#profile-2"/);
  assert.doesNotMatch(source + page, /DiscoveryModeSelect|name="(?:mode|url)"|allowlist|hybrid/i);
  assert.match(page, /href="\/programs"/);
  assert.match(page, /\/discovery\/runs\/\$\{encodeURIComponent\(run.id\)\}/);
  assert.match(page, /searchGuidance\(latest\)/);
  assert.match(page, /searchGuidance\(run\)/);
  assert.match(page, /View results/);
});

test('search actions and entry pages share server-only provider configuration and disclose Gemini usage', async () => {
  const read = (file: string) => readFile(new URL('../app/' + file, import.meta.url), 'utf8');
  const actions = await read('actions.ts');
  assert.equal(actions.match(/provider: createSearchProvider\(repositories\.usage\)/g)?.length, 2);
  for (const page of ['discovery', 'programs', 'workspace']) {
    const source = await read(`(owner)/${page}/page.tsx`);
    assert.match(source, /searchConfigured\(\)/);
    assert.doesNotMatch(source, /SEARCH_PROVIDER_API_KEY|GEMINI_SEARCH_API_KEY/);
  }
  const privacy = await read('privacy/page.tsx');
  assert.match(privacy, /Google Gemini/);
  assert.match(privacy, /free-tier Gemini/);
});
