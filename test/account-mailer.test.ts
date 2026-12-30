import assert from 'node:assert/strict';
import test from 'node:test';
import { accountMailer } from '../src/application/account-auth.ts';

test('Resend uses AUTH_MAIL_FROM first, preserves the key and uses a stable welcome idempotency key', async (t) => {
  const original = process.env;
  const originalFetch = globalThis.fetch;
  t.after(() => { process.env = original; globalThis.fetch = originalFetch; });
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'test-key', EMAIL_FROM: 'fallback@example.test', AUTH_MAIL_FROM: 'primary@example.test' };
  const requests: RequestInit[] = [];
  globalThis.fetch = async (_url, options) => { requests.push(options!); return new Response('{}', { status: 200 }); };
  const mailer = accountMailer();
  await mailer.sendCode('user@example.test', '012345', 'verify');
  await mailer.sendWelcome('user@example.test', 'user-id');
  await mailer.sendWelcome('user@example.test', 'user-id');
  assert.equal(new Headers(requests[0]!.headers).get('authorization'), 'Bearer test-key');
  assert.equal(JSON.parse(String(requests[0]!.body)).from, 'primary@example.test');
  assert.match(JSON.parse(String(requests[0]!.body)).text, /012345/);
  assert.equal(new Headers(requests[1]!.headers).get('Idempotency-Key'), 'gradreach-welcome/user-id');
  assert.equal(new Headers(requests[2]!.headers).get('Idempotency-Key'), 'gradreach-welcome/user-id');
});

test('sender fallback handles absent and whitespace-only primary values', async (t) => {
  const original = process.env;
  const originalFetch = globalThis.fetch;
  t.after(() => { process.env = original; globalThis.fetch = originalFetch; });
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'test-key', EMAIL_FROM: 'fallback@example.test' };
  let from = '';
  globalThis.fetch = async (_url, options) => { from = JSON.parse(String(options?.body)).from; return new Response('{}'); };
  for (const primary of ['', '   ']) {
    process.env.AUTH_MAIL_FROM = primary;
    await accountMailer().sendCode('user@example.test', '012345', 'reset');
    assert.equal(from, 'fallback@example.test');
  }
  process.env.AUTH_MAIL_FROM = '  primary@example.test  ';
  await accountMailer().sendCode('user@example.test', '012345', 'reset');
  assert.equal(from, 'primary@example.test');
});

test('missing and whitespace-only keys or senders fail closed without making a request', (t) => {
  const original = process.env;
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const logs: unknown[][] = [];
  t.after(() => { process.env = original; globalThis.fetch = originalFetch; console.error = originalError; });
  globalThis.fetch = async () => { throw new Error('Must not contact provider'); };
  console.error = (...args) => { logs.push(args); };
  process.env = { ...original, NODE_ENV: 'production', AUTH_MAIL_FROM: 'sender@example.test' };
  delete process.env.EMAIL_FROM;
  for (const key of ['', '   ', ' test-key', 'test-key ']) {
    process.env.RESEND_API_KEY = key;
    assert.throws(accountMailer, /Email delivery unavailable/);
  }
  process.env.RESEND_API_KEY = 'test-key';
  process.env.AUTH_MAIL_FROM = '  ';
  process.env.EMAIL_FROM = '  ';
  assert.throws(accountMailer, /Email delivery unavailable/);
  process.env.AUTH_MAIL_FROM = 'not an email';
  process.env.EMAIL_FROM = 'fallback@example.test';
  assert.throws(accountMailer, /Email delivery unavailable/);
  assert.match(JSON.stringify(logs), /missing_resend_api_key/);
  assert.match(JSON.stringify(logs), /missing_sender/);
});

test('provider failures distinguish 401 from sender restrictions, validation and rate limits without leaking data', async (t) => {
  const original = process.env;
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const logs: unknown[][] = [];
  t.after(() => { process.env = original; globalThis.fetch = originalFetch; console.error = originalError; });
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'private-key', AUTH_MAIL_FROM: 'sender@example.test' };
  console.error = (...args) => { logs.push(args); };
  const cases = [
    { status: 401, category: 'delivery_auth_failed', name: 'invalid_api_key' },
    { status: 403, category: 'delivery_forbidden', name: 'validation_error' },
    { status: 422, category: 'delivery_rejected', name: 'validation_error' },
    { status: 429, category: 'delivery_rate_limited', name: 'rate_limit_exceeded' },
    { status: 500, category: 'delivery_provider_failed', name: 'application_error' },
  ];
  for (const entry of cases) {
    globalThis.fetch = async () => new Response(JSON.stringify({ name: entry.name, message: 'private provider payload recipient@example.test 012345 private-key' }), { status: entry.status, headers: { 'content-type': 'application/json' } });
    await assert.rejects(accountMailer().sendCode('recipient@example.test', '012345', 'verify'), /Email delivery unavailable/);
    const output = JSON.stringify(logs.pop());
    assert.match(output, new RegExp(entry.category));
    assert.match(output, new RegExp(String(entry.status)));
    if (entry.name === 'invalid_api_key' || entry.name === 'validation_error') {
      assert.match(output, new RegExp(entry.name));
    }
    assert.doesNotMatch(output, /recipient@example\.test|012345|private-key|private provider payload/);
  }
});

test('network errors and untrusted provider fields never leak their contents to logs', async (t) => {
  const original = process.env;
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const logs: unknown[][] = [];
  t.after(() => { process.env = original; globalThis.fetch = originalFetch; console.error = originalError; });
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'private-key', AUTH_MAIL_FROM: 'sender@example.test' };
  console.error = (...args) => { logs.push(args); };
  const cases: Array<{ fetch: typeof globalThis.fetch; category: string }> = [
    { fetch: async () => new Response(JSON.stringify({ name: 'recipient@example.test 012345 private-key', message: 'secret' }), { status: 403 }), category: 'delivery_forbidden' },
    { fetch: async () => new Response(JSON.stringify({ name: 'private-key', message: 'x'.repeat(8192) }), { status: 403 }), category: 'delivery_forbidden' },
    { fetch: async () => { throw new DOMException('recipient@example.test 012345 private-key', 'TimeoutError'); }, category: 'delivery_timeout' },
    { fetch: async () => { throw new Error('recipient@example.test 012345 private-key'); }, category: 'delivery_network_failed' },
  ];
  for (const entry of cases) {
    globalThis.fetch = entry.fetch;
    await assert.rejects(accountMailer().sendCode('recipient@example.test', '012345', 'verify'), /Email delivery unavailable/);
    const output = JSON.stringify(logs.pop());
    assert.match(output, new RegExp(entry.category));
    assert.doesNotMatch(output, /recipient@example\.test|012345|private-key|secret/);
  }
});

test('403 validation hints identify only known restrictions and never expose the message', async (t) => {
  const original = process.env;
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const logs: unknown[][] = [];
  t.after(() => { process.env = original; globalThis.fetch = originalFetch; console.error = originalError; });
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'private-key', AUTH_MAIL_FROM: 'sender@example.test' };
  console.error = (...args) => { logs.push(args); };
  for (const [message, hint] of [
    ['You can only send testing emails to your own email address (person@example.test).', 'sandbox_recipient'],
    ['The private.example domain is not verified.', 'sender_domain_unverified'],
    ['Contact person@example.test regarding private-key 012345', 'unknown'],
  ] as const) {
    globalThis.fetch = async () => Response.json({ name: 'validation_error', message }, { status: 403 });
    await assert.rejects(accountMailer().sendCode('person@example.test', '012345', 'verify'), /Email delivery unavailable/);
    const output = logs.pop();
    assert.deepEqual(output?.slice(1), ['delivery_forbidden', 403, 'validation_error', hint]);
    assert.doesNotMatch(JSON.stringify(output), /private|person|@|012345/);
  }
});

test('unconfigured development mail fails closed instead of providing a console PIN sender', (t) => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = { ...original, NODE_ENV: 'development', RESEND_API_KEY: '', AUTH_MAIL_FROM: '', EMAIL_FROM: '' };
  assert.throws(accountMailer, /Email delivery unavailable/);
});
