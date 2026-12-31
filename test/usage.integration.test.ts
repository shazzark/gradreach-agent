import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { assertMongoTestUri, getEnabledMongoTestUri } from './mongo-test-uri.ts';
import { UsageLimitError, UsageStore } from '../src/infrastructure/usage.ts';

const uri = getEnabledMongoTestUri({ enabled: process.env.RUN_MONGODB_INTEGRATION, uri: process.env.MONGODB_TEST_URI });
test('account and project limits serialize concurrent requests and retain uncertain charges', {
  skip: !uri && 'Requires disposable MongoDB',
}, async t => {
  assertMongoTestUri(uri!);
  const client = await MongoClient.connect(uri!);
  const db = client.db();
  const owner = randomUUID();
  const other = randomUUID();
  const prior = process.env;
  process.env = { ...prior, GRADREACH_OWNER_ACCOUNT_ID: owner };
  const months = ['8118-01', '8118-02'];
  let now = new Date('8118-01-31T23:59:59Z');
  const policy = JSON.stringify({ model: 'gemini-test', reservePerCall: 1, inputPerMillion: 1, outputPerMillion: 2,
    perGroundingQuery: 0.01, accountMonthly: 2, projectMonthly: 3 });
  const a = new UsageStore(db, owner, policy, () => now);
  const b = new UsageStore(db, other, policy, () => now);
  const budgets = db.collection<{ _id: string }>('research_budgets');
  t.after(async () => {
    process.env = prior;
    await client.close();
  });
  assert.equal(await budgets.countDocuments({ _id: { $in: months } }), 0);
  assert.equal(await db.collection('research_usage').countDocuments({ month: { $in: months } }), 0);
  try {
    let dispatched = 0;
    const dispatch = async () => { dispatched++; };
    await assert.rejects(a.measure('search', 'gemini-other', dispatch), UsageLimitError);
    const attempts = await Promise.allSettled(Array.from({ length: 12 }, () => a.measure('search', 'gemini-test', dispatch)));
    assert.equal(attempts.filter(x => x.status === 'fulfilled').length, 2);
    assert.equal(dispatched, 2);
    assert.equal((await a.snapshot()).budget?.remaining, 0);
    assert.deepEqual((await b.snapshot()).rows, []);
    await assert.rejects(b.snapshot(true), /Forbidden/);
    await assert.rejects(b.measure('extraction', 'gemini-test', async () => { throw new Error('secret text'); }));
    await assert.rejects(b.measure('search', 'gemini-test', dispatch), UsageLimitError);
    const project = await a.snapshot(true);
    assert.equal(project.rows.length, 2);
    assert.equal(project.budget?.status, 'blocked');
    assert.equal((await b.snapshot()).rows[0]?.failed, 1);
    assert.equal((await a.snapshot()).rows[0]?.calls, 2);
    assert.doesNotMatch(JSON.stringify(project), /secret text/);
    now = new Date('8118-02-01T00:00:00Z');
    await b.measure('search', 'gemini-test', async report => report({
      promptTokenCount: 120, candidatesTokenCount: 20, groundingQueries: 2, extra: 'private text',
    }));
    const current = await b.snapshot();
    assert.equal(current.rows[0]?.input, 120);
    assert.equal(current.budget?.used, 20160);
    assert.equal(current.budget?.remaining, 1979840);
    const saved = await db.collection('research_usage').find({ month: { $in: months } }).toArray();
    assert.doesNotMatch(JSON.stringify(saved), /secret text|private text/);
  } finally {
    await db.collection('research_usage').deleteMany({ month: { $in: months } });
    await budgets.deleteMany({ _id: { $in: months } });
  }
});
