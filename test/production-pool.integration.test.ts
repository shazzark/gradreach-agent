import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { assertMongoTestUri, getEnabledMongoTestUri } from './mongo-test-uri.ts';
import { webRepositories } from '../src/web/web-repositories.ts';
import { closeWebMongo, webMongoClient } from '../src/infrastructure/web-mongo.ts';
import { GET } from '../app/api/health/route.ts';

const uri = getEnabledMongoTestUri({ enabled: process.env.RUN_MONGODB_INTEGRATION, uri: process.env.MONGODB_TEST_URI });

test('web requests reuse a bounded Mongo pool without sharing account data, health stays available after a lease closes', {
  skip: !uri && 'Requires opt-in disposable MongoDB',
}, async t => {
  assertMongoTestUri(uri!);
  const env = process.env;
  process.env = { ...env, MONGODB_URI: uri!, MONGODB_DATABASE: 'gradreach_test' };
  const users = [randomUUID(), randomUUID()];
  t.after(async () => {
    try { await closeWebMongo(); } finally { process.env = env; }
  });
  const client = await webMongoClient(uri!);
  const [alice, bob] = await Promise.all([webRepositories(users[0]!), webRepositories(users[1]!)]);
  assert.equal(client.options.maxPoolSize, 10);
  assert.equal(alice.client, client);
  assert.equal(bob.client, client);
  assert.notEqual(alice.repositories, bob.repositories);
  const documents = client.db('gradreach_test').collection('workspace_discovery_schedule');
  try {
    const { DEFAULT_DISCOVERY_SCHEDULE } = await import('../src/application/automatic-discovery.ts');
    await alice.repositories.discoverySchedule.save({ ...DEFAULT_DISCOVERY_SCHEDULE, countries: ['Japan'] });
    await alice.close();
    assert.equal(await bob.repositories.discoverySchedule.get(), undefined);
    await bob.close();
    const responses = await Promise.all(Array.from({ length: 12 }, () => GET()));
    for (const response of responses) {
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { ok: true });
    }
    assert.equal(await webMongoClient(uri!), client);
    process.env.MONGODB_DATABASE = 'changed';
    assert.equal((await GET()).status, 503);
    assert.throws(() => webMongoClient(uri!), /restart_required/);
    process.env.MONGODB_DATABASE = 'gradreach_test';
  } finally {
    await documents.deleteMany({ '_id.userId': { $in: users } });
  }
});
