import assert from 'node:assert/strict';
import test from 'node:test';
import { isDevAuthBypassEnabled, isOwnerSession, requireOwnerSession } from '../src/web/owner-access.ts';

test('dev auth bypass requires literal true outside production', (t) => {
  const env: NodeJS.ProcessEnv = { ...process.env };
  const original = process.env;
  process.env = env;
  t.after(() => { process.env = original; });
  for (const mode of ['development', 'test', 'production']) {
    Object.assign(env, { NODE_ENV: mode });
    for (const value of [undefined, '', 'false', 'TRUE', '1', 'true ', 'true']) {
      if (value === undefined) delete env.GRADREACH_DEV_BYPASS_AUTH;
      else env.GRADREACH_DEV_BYPASS_AUTH = value;
      const expected = value === 'true' && mode !== 'production';
      assert.equal(isDevAuthBypassEnabled(), expected);
      assert.equal(isOwnerSession(null, undefined), expected);
    }
  }
});

test('requireOwner receives a request-local owner email without calling Auth.js', async (t) => {
  const original = process.env;
  process.env = { ...original, NODE_ENV: 'development', GRADREACH_DEV_BYPASS_AUTH: 'true' };
  t.after(() => { process.env = original; });
  const unexpected = () => assert.fail('Unexpected authentication or redirect');
  delete process.env.GRADREACH_OWNER_EMAIL;
  assert.deepEqual(await requireOwnerSession(unexpected, unexpected), { ownerEmail: 'dev-bypass@local.invalid', user: { email: 'dev-bypass@local.invalid', isOwner: true } });
  process.env.GRADREACH_OWNER_EMAIL = 'owner@example.invalid';
  assert.equal((await requireOwnerSession(unexpected, unexpected)).user?.email, 'owner@example.invalid');
});
