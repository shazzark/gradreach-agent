import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { createUserRepositories } from '../src/infrastructure/mongo-storage.ts';
import { assertMongoTestUri, getEnabledMongoTestUri } from './mongo-test-uri.ts';

const uri = getEnabledMongoTestUri({ enabled: process.env.RUN_MONGODB_INTEGRATION, uri: process.env.MONGODB_TEST_URI });

test('application plans persist per account, reject stale writes and survive checklist pause and resume', {
  skip: !uri && 'Requires opt-in disposable MongoDB',
}, async t => {
  assertMongoTestUri(uri!);
  const client = await MongoClient.connect(uri!);
  const db = client.db();
  const a = randomUUID(), b = randomUUID();
  t.after(async () => {
    try {
      for (const name of ['workspace_journey', 'workspace_opportunities']) {
        await db.collection(name).deleteMany({ '_id.userId': { $in: [a, b] } });
      }
    } finally { await client.close(); }
  });
  const first = createUserRepositories(db, a);
  const other = createUserRepositories(db, b);
  const id = 'phase18';
  const plan = { stage: 'submitted', target: '2028-09-01', notes: 'Example record', nextStep: 'Check portal', revision: 0 };
  await first.opportunities.save({ id, type: 'msc_program', institution: 'Fixture University', name: 'MSc Test', country: 'Canada', intake: '2028',
    sourceEvidence: { sourceUrl: 'https://example.edu/msc', checkedAt: '2027-01-01', uncertainty: '', verification: 'reviewed', excerpt: 'MSc Test.' } });
  await assert.rejects(other.journey.savePlan(id, plan));
  assert.equal(await first.journey.savePlan(id, plan), false);
  await first.journey.update(id, 'start');
  await first.journey.update(id, 'check', 'documents');
  await assert.rejects(first.journey.savePlan(id, { ...plan, stage: 'unknown' }));
  assert.equal(await first.journey.savePlan(id, plan), true);
  assert.equal(await first.journey.savePlan(id, { ...plan, notes: 'Stale' }), false);
  await first.journey.update(id, 'pause');
  assert.equal(await first.journey.savePlan(id, { ...plan, revision: 1 }), false);
  await first.journey.update(id, 'start');
  assert.deepEqual(await other.journey.list(), []);
  const [entry] = await createUserRepositories(db, a).journey.list();
  assert.deepEqual(entry?.plan, { ...plan, revision: 1 });
  assert.deepEqual(entry?.done, ['documents']);
  assert.equal(await first.journey.savePlan(id, { ...plan, revision: 1, notes: '', stage: 'offer' }), true);
  assert.equal((await first.journey.list())[0]?.plan?.notes, '');
  assert.doesNotMatch(JSON.stringify(await first.opportunities.get(id)), /Example record/);
});

test('inbox isolates preferences and tickets, deduplicates requests and restricts resolution', {
  skip: !uri && 'Requires opt-in disposable MongoDB',
}, async t => {
  const { inbox } = await import('../src/infrastructure/inbox.ts');
  assertMongoTestUri(uri!);
  const client = await MongoClient.connect(uri!);
  const db = client.db();
  const a = randomUUID(), b = randomUUID(), owner = randomUUID();
  const prior = process.env;
  process.env = { ...prior, GRADREACH_OWNER_ACCOUNT_ID: owner };
  t.after(async () => {
    process.env = prior;
    await db.collection('support_cases').deleteMany({ account: a });
    await db.collection<{ _id: string }>('inbox_preferences').deleteOne({ _id: a });
    await client.close();
  });
  const mine = inbox(db,a), other = inbox(db,b), admin = inbox(db,owner);
  await mine.change('reminders','off');
  await mine.change('read','a'.repeat(64));
  await Promise.all([mine.change('open','plan'), mine.change('open','plan')]);
  assert.equal((await mine.load()).mine.length, 1);
  assert.deepEqual(await other.load(), { reminders: true, read: [], mine: [], queue: [] });
  const ref = (await admin.load()).queue.find(row => row.account === a)!.reference;
  await assert.rejects(other.change('resolve',ref));
  await assert.rejects(mine.change('open','arbitrary'));
  await admin.change('resolve',ref);
  assert.ok((await mine.load()).mine[0]?.closed);
});
