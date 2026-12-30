import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { AuthError } from '../src/application/account-auth.ts';

// Exercise the server actions while replacing request headers and the database
// gateway with controlled test doubles; no network or database is needed.
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(specifier, context, next) {
    if (specifier === 'next/headers') return { url: 'data:text/javascript,export async function headers(){return new Headers()}', shortCircuit: true };
    if (specifier === './account-service.ts' && context.parentURL?.endsWith('/src/web/account-actions.ts')) {
      return { url: 'data:text/javascript,export function accountRequestContext(){return {}};export function reportAccountFailure(){};export async function withAccountAuth(c,op){return op(globalThis.__accountFlowTestService)}', shortCircuit: true };
    }
    return next(specifier, context);
  }
`));

test('signup navigates to verification for generic success and keeps errors on the form', async (t) => {
  const globals = globalThis as typeof globalThis & { __accountFlowTestService?: Record<string, () => Promise<void>> };
  t.after(() => { delete globals.__accountFlowTestService; });
  const { signupAction, verifyAction } = await import('../src/web/account-actions.ts');
  const form = new FormData();
  form.set('email', ' person@example.test ');
  form.set('password', 'not-persisted-123');
  globals.__accountFlowTestService = { signup: async () => {} };
  const success = await signupAction({ message: '' }, form);
  assert.equal(success.next, 'verify');
  assert.equal(success.email, 'person@example.test');
  assert.ok(!JSON.stringify(success).includes('not-persisted-123'));
  globals.__accountFlowTestService = { signup: async () => { throw new AuthError('sensitive database detail', 409); } };
  const conflict = await signupAction({ message: '' }, form);
  assert.equal(conflict.conflict, true);
  assert.match(conflict.message, /account already exists/i);
  assert.equal(conflict.next, undefined);
  assert.doesNotMatch(JSON.stringify(conflict), /person@example|sensitive|not-persisted/);
  globals.__accountFlowTestService = { signup: async () => { throw new AuthError('limited', 429); } };
  const limited = await signupAction({ message: '' }, form);
  assert.equal(limited.conflict, undefined);
  assert.equal(limited.next, undefined);
  assert.match(limited.message, /wait a minute/);
  globals.__accountFlowTestService = { signup: async () => { throw new AuthError('invalid', 400); } };
  assert.equal((await signupAction({ message: '' }, form)).next, undefined);
  globals.__accountFlowTestService = { signup: async () => { throw new Error('database details'); } };
  const unavailable = await signupAction({ message: '' }, form);
  assert.equal(unavailable.next, undefined);
  assert.doesNotMatch(unavailable.message, /database details/);
  globals.__accountFlowTestService = { signup: async () => { throw new AuthError('provider details', 503); } };
  const mailUnavailable = await signupAction({ message: '' }, form);
  assert.equal(mailUnavailable.next, undefined);
  assert.equal(mailUnavailable.message, unavailable.message);
  assert.doesNotMatch(JSON.stringify(mailUnavailable), /provider details|person@example|not-persisted/);
  globals.__accountFlowTestService = { verify: async () => {} };
  assert.equal((await verifyAction({ message: '' }, form)).next, 'login');
  globals.__accountFlowTestService = { verify: async () => { throw new AuthError('invalid', 400); } };
  const invalid = await verifyAction({ message: '' }, form);
  assert.equal(invalid.next, undefined);
  assert.match(invalid.message, /code is invalid or expired/);
  assert.doesNotMatch(invalid.message, /person@example/);
});

test('password recovery advances only with a verified ticket and matching passwords', async (t) => {
  const globals = globalThis as typeof globalThis & { __accountFlowTestService?: Record<string, (data: Record<string, string>) => Promise<unknown>> };
  t.after(() => { delete globals.__accountFlowTestService; });
  const { forgotAction, resendAction, resetVerifyAction, resetAction } = await import('../src/web/account-actions.ts');
  const form = new FormData();
  const initial = { message: '' };
  let saves = 0;
  globals.__accountFlowTestService = {
    forgot: async () => {},
    resend: async () => {},
    verifyReset: async ({ code }) => {
      if (code !== '023456') throw new AuthError('invalid');
      return { ticket: 'example-ticket' };
    },
    reset: async ({ ticket }) => {
      if (ticket !== 'example-ticket') throw new AuthError('invalid');
      saves++;
    },
  };
  form.set('email', 'user@example.test');
  const sent = await forgotAction(initial, form);
  const resent = await resendAction(initial, form);
  form.set('email', 'unknown@example.test');
  assert.equal(sent.ok, true);
  assert.deepEqual(await forgotAction(initial, form), sent);
  assert.deepEqual(await resendAction(initial, form), resent);
  assert.equal(resent.conflict, undefined);
  form.set('email', 'user@example.test');
  form.set('code', '000000');
  assert.equal((await resetVerifyAction(initial, form)).ticket, undefined);
  form.set('code', '023456');
  const verified = await resetVerifyAction(initial, form);
  assert.ok(verified.ticket);
  form.set('password', 'Newpassword123');
  form.set('confirmPassword', 'Newpassword123');
  assert.ok(!(await resetAction(initial, form)).ok);
  form.set('ticket', verified.ticket);
  form.set('confirmPassword', 'Different123');
  assert.match((await resetAction(initial, form)).message, /do not match/);
  assert.equal(saves, 0);
  form.set('confirmPassword', 'Newpassword123');
  assert.equal((await resetAction(initial, form)).ok, true);
  assert.equal(saves, 1);
});
