import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { MongoNetworkError } from 'mongodb';
import { monitorDocument, identifyRequest, requestTrace } from '../src/infrastructure/monitor-events.ts';
import { routeLabel } from '../src/interfaces/monitor-http.ts';
import { googleFailure } from '../src/application/account-auth.ts';

test('request monitoring never records callback queries, unknown routes or personal metadata', () => {
  assert.equal(routeLabel('/api/auth/callback/google?code=secret'), 'api_auth');
  assert.equal(routeLabel('/admin/users/private'), 'admin');
  assert.equal(routeLabel('/unknown/123456'), 'other');
  assert.equal(routeLabel('/api/health'), undefined);
  const input = {
    status: 'failed' as const, category: 'auth', action: 'google_signin', reason: 'private@example.test',
    userId: 'private', requestId: 'invalid', durationMs: -1, model: 'private', otp: '123456', cookie: 'private',
  };
  const result = monitorDocument(input);
  assert.equal(result.reason, 'unknown');
  assert.deepEqual(Object.keys(result).sort(), ['_id', 'action', 'at', 'category', 'reason', 'status']);
  assert.equal(googleFailure(new MongoNetworkError('private')), 'database_failure');
  assert.equal(googleFailure(new Error('private')), 'authentication_unavailable');
});

test('request identifiers and authenticated actors are independent across concurrent requests', async () => {
  await Promise.all(Array.from({ length: 10 }, async () => {
    const userId = randomUUID();
    const requestId = randomUUID();
    await requestTrace.run({ requestId }, async () => {
      identifyRequest(userId);
      await new Promise(resolve => setImmediate(resolve));
      const doc = monitorDocument({ category: 'http', action: 'get_workspace', status: 'success' });
      assert.equal(doc.userId, userId);
      assert.equal(doc.requestId, requestId);
    });
  }));
  assert.equal(requestTrace.getStore(), undefined);
});
