import assert from 'node:assert/strict';
import test from 'node:test';
import { accountMailer } from '../src/application/account-auth.ts';

test('Resend mail prefers AUTH_MAIL_FROM and uses a stable welcome idempotency key', async (t) => {
  const original = process.env;
  const originalFetch = globalThis.fetch;
  t.after(() => { process.env = original; globalThis.fetch = originalFetch; });
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'test-key', EMAIL_FROM: 'sender@example.test', AUTH_MAIL_FROM: 'legacy@example.test' };
  const requests: RequestInit[] = [];
  globalThis.fetch = async (_url, options) => { requests.push(options!); return new Response('{}', { status: 200 }); };
  const mailer = accountMailer();
  await mailer.sendCode('user@example.test', '012345', 'verify');
  await mailer.sendWelcome('user@example.test', 'user-id');
  await mailer.sendWelcome('user@example.test', 'user-id');
  const codeBody = JSON.parse(String(requests[0]!.body));
  assert.equal(codeBody.from, 'legacy@example.test');
  assert.match(codeBody.text, /012345/);
  assert.equal(new Headers(requests[1]!.headers).get('Idempotency-Key'), 'gradreach-welcome/user-id');
  assert.equal(new Headers(requests[2]!.headers).get('Idempotency-Key'), 'gradreach-welcome/user-id');
});

test('Resend mail accepts EMAIL_FROM as a fallback', async (t) => {
  const original = process.env;
  const originalFetch = globalThis.fetch;
  t.after(() => { process.env = original; globalThis.fetch = originalFetch; });
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'test-key', EMAIL_FROM: 'sender@example.test' };
  delete process.env.AUTH_MAIL_FROM;
  let from = '';
  globalThis.fetch = async (_url, options) => { from = JSON.parse(String(options?.body)).from; return new Response('{}'); };
  await accountMailer().sendCode('user@example.test', '012345', 'reset');
  assert.equal(from, 'sender@example.test');
});

test('mail configuration failures are safe and fail closed in production', (t) => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = { ...original, NODE_ENV: 'production' };
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  delete process.env.AUTH_MAIL_FROM;
  assert.throws(accountMailer, /Email delivery unavailable/);
});

test('mail provider errors are logged without provider payloads or recipient details', async (t) => {
  const original = process.env;
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const logs: unknown[][] = [];
  t.after(() => { process.env = original; globalThis.fetch = originalFetch; console.error = originalError; });
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'private-key', EMAIL_FROM: 'sender@example.test' };
  globalThis.fetch = async () => new Response('private provider payload', { status: 500 });
  console.error = (...args) => { logs.push(args); };
  await assert.rejects(accountMailer().sendCode('recipient@example.test', '012345', 'verify'), /Email delivery unavailable/);
  assert.deepEqual(logs, [['[account-mail] %s', 'delivery_provider_failed']]);
});

test('mail failure diagnostics distinguish provider status, timeout and network errors', async (t) => {
  const original = process.env;
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const logs: unknown[][] = [];
  t.after(() => { process.env = original; globalThis.fetch = originalFetch; console.error = originalError; });
  process.env = { ...original, NODE_ENV: 'production', RESEND_API_KEY: 'private-key', AUTH_MAIL_FROM: 'sender@example.test' };
  console.error = (...args) => { logs.push(args); };
  const cases: Array<{ fetch: typeof globalThis.fetch; category: string }> = [
    { fetch: async () => new Response('private data', { status: 401 }), category: 'delivery_auth_failed' },
    { fetch: async () => new Response('private data', { status: 429 }), category: 'delivery_rate_limited' },
    { fetch: async () => new Response('private data', { status: 422 }), category: 'delivery_rejected' },
    { fetch: async () => { throw new DOMException('private data', 'TimeoutError'); }, category: 'delivery_timeout' },
    { fetch: async () => { throw new Error('private data'); }, category: 'delivery_network_failed' },
  ];
  for (const entry of cases) {
    globalThis.fetch = entry.fetch;
    await assert.rejects(accountMailer().sendCode('recipient@example.test', '012345', 'verify'), /Email delivery unavailable/);
    assert.deepEqual(logs.pop(), ['[account-mail] %s', entry.category]);
  }
});
