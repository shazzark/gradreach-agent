import test from 'node:test';
import assert from 'node:assert/strict';
import { productionChecks, runPreflight } from '../src/interfaces/production-preflight.ts';
import { databaseReady } from '../src/infrastructure/web-mongo.ts';
import { GET } from '../app/api/health/route.ts';

const config = {
  NODE_ENV: 'production', AUTH_SECRET: 'session-fixture-'.repeat(3), AUTH_TRUST_HOST: 'true', AUTH_URL: 'https://portal.example.org',
  MONGODB_URI: 'mongodb://fixture:fixture@db.example.org/gradreach?tls=true', RESEND_API_KEY: 'synthetic-key',
  AUTH_MAIL_FROM: '  ', EMAIL_FROM: 'Example <welcome@example.org>', GEMINI_SEARCH_API_KEY: 'fixture',
};

test('production preflight defaults to offline checks and validates fallback sender without printing configuration', async () => {
  const result = await runPreflight(config);
  assert.deepEqual(result, { ok: true, failures: [], warnings: ['spending_limit_unconfigured', 'owner_dashboard_disabled'], database: 'skipped' });
  const failed = await runPreflight(config, async () => { throw new Error(config.MONGODB_URI); });
  assert.deepEqual(failed.failures, ['database_ping']);
  assert.doesNotMatch(JSON.stringify(failed), /fixture|example|mongodb:|synthetic-key/);
  assert.equal((await runPreflight(config, async () => true)).database, 'passed');
});

test('unsafe production flags, secrets, database, pricing and origin failures block even the optional ping', async () => {
  let requested = false;
  const result = await runPreflight({ ...config, MONGODB_URI: 'mongodb://db.example.org/test',
    NEXT_PUBLIC_SITE_URL: 'https://unrelated.example.org', AUTH_SECRET: 'short', GRADREACH_ALLOW_DATA_RESET: 'true',
    GRADREACH_DISCOVERY_SCHEDULER_ENABLED: 'true', OUTREACH_SENDING_ENABLED: 'true', GRADREACH_DEV_BYPASS_AUTH: 'true',
    GRADREACH_USAGE_POLICY: '{', AUTH_MAIL_FROM: 'invalid', GRADREACH_OWNER_ACCOUNT_ID: 'unsafe' },
    async () => { requested = true; return true; });
  assert.equal(requested, false);
  for (const code of ['database_selection', 'database_tls', 'https_origin', 'session_secret', 'GRADREACH_ALLOW_DATA_RESET',
    'GRADREACH_DISCOVERY_SCHEDULER_ENABLED', 'OUTREACH_SENDING_ENABLED', 'GRADREACH_DEV_BYPASS_AUTH',
    'usage_configuration', 'mail_sender', 'owner_account']) assert.ok(result.failures.includes(code), code);
  assert.ok(productionChecks({ ...config, MONGODB_URI: 'bad' }).failures.includes('database_uri'));
  assert.ok(productionChecks({ ...config, PAYSTACK_TEST_SECRET_KEY: 'sk_test_fixture' }).failures.includes('test_billing_enabled'));
});

test('health is bounded even for a stalled initial connection and responses are private and non-indexable', async t => {
  assert.equal(await databaseReady(async () => new Promise(() => {}), 10), false);
  assert.equal(await databaseReady(async () => { throw new Error(); }), false);
  assert.equal(await databaseReady(async () => ({})), true);
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { ...env, MONGODB_URI: '' };
  const response = await GET();
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ok: false });
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('DeepSeek preflight checks language and web search credentials separately', () => {
  const env = {...config, GRADREACH_AI_PROVIDER:'deepseek', GEMINI_SEARCH_API_KEY:''};
  assert.deepEqual(productionChecks(env).failures, ['deepseek','brave_search']);
  const withChat = {...env, DEEPSEEK_API_KEY:'chat-fixture'};
  assert.deepEqual(productionChecks(withChat).failures, ['brave_search']);
  assert.deepEqual(productionChecks({...withChat, SEARCH_PROVIDER_API_KEY:'brave-fixture'}).failures, []);
});
