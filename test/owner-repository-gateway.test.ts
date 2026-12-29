import assert from 'node:assert/strict';
import test from 'node:test';
import { OwnerAccessDenied, withUserRepositories } from '../src/web/owner-repository-gateway.ts';
import type { GradReachRepositories } from '../src/infrastructure/mongo-storage.ts';

const repositories = {} as GradReachRepositories;

test('missing user identity is denied before connecting to user data', async () => {
  for (const session of [null, {}, { user: {} }, { user: { id: '' } }]) {
    let connected = false;
    await assert.rejects(withUserRepositories({
      getSession: async () => session,
      async connect() { connected = true; throw new Error('must not connect'); },
    }, async () => 'private'), OwnerAccessDenied);
    assert.equal(connected, false);
  }
});

test('the authenticated user id selects the repository and the client always closes', async () => {
  const connected: string[] = [];
  let closes = 0;
  const input = {
    getSession: async () => ({ user: { id: 'user-one' } }),
    async connect(id: string) {
      connected.push(id);
      return { repositories, client: undefined as never, async close() { closes += 1; } };
    },
  };
  assert.equal(await withUserRepositories(input, async (actual) => {
    assert.equal(actual, repositories);
    return 'ok';
  }), 'ok');
  await assert.rejects(withUserRepositories(input, async () => { throw new Error('operation failed'); }), /operation failed/);
  assert.deepEqual(connected, ['user-one', 'user-one']);
  assert.equal(closes, 2);
});
