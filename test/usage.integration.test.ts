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
    const ds = new UsageStore(db, owner, policy.replace('gemini-test','deepseek-test'), () => now);
    await assert.rejects(a.measure('search','brave-search',dispatch), UsageLimitError);
    await assert.rejects(ds.measure('chat','brave-search',dispatch), UsageLimitError);
    await ds.measure('search','brave-search', async report => report({
      promptTokenCount: 0, candidatesTokenCount: 0, groundingQueries: 1,
    }));
    await ds.measure('chat','deepseek-test', async report => report({
      promptTokenCount: 10, candidatesTokenCount: 20,
    }));
    assert.equal((await ds.snapshot()).budget?.used, 10050);
    const saved = await db.collection('research_usage').find({ month: { $in: months } }).toArray();
    assert.doesNotMatch(JSON.stringify(saved), /secret text|private text/);
  } finally {
    await db.collection('research_usage').deleteMany({ month: { $in: months } });
    await budgets.deleteMany({ _id: { $in: months } });
  }
});

test('administration restricts read and write, preserves the owner, audits mutations and reconciles reports', {
  skip: !uri && 'Requires disposable MongoDB',
}, async t => {
  const { Administration, AccessDenied } = await import('../src/infrastructure/administration.ts');
  assertMongoTestUri(uri!);
  const client = await MongoClient.connect(uri!);
  const db = client.db();
  const owner = randomUUID();
  const target = randomUUID();
  const prior = process.env;
  process.env = { ...prior, GRADREACH_OWNER_ACCOUNT_ID: owner };
  const users = db.collection<{ _id: string; email: string; createdAt: Date; emailVerifiedAt: Date; tokenVersion: number;
    adminHistory?: { action: string }[]; suspendedAt?: Date | null }>('users');
  const settings = db.collection<{ _id: string }>('admin_settings');
  const at = new Date();
  const month = at.toISOString().slice(0, 7);
  const model = 'gemini-' + randomUUID();
  const userIds = [owner, target];
  t.after(async () => {
    process.env = prior;
    await client.close();
  });
  assert.equal(await settings.countDocuments({}), 0);
  try {
    await users.insertMany(userIds.map(_id => ({
      _id, email: _id + '@example.org', tokenVersion: 1, emailVerifiedAt: at, createdAt: at,
    })));
    const admin = new Administration(db, { id: owner, tokenVersion: 1 });
    const suspend = { target, action: 'suspend', version: '1', confirmed: 'yes' };
    for (const invalid of [{ id: target, tokenVersion: 1 }, { id: owner, tokenVersion: 0 }]) {
      const denied = new Administration(db, invalid);
      await assert.rejects(denied.dashboard(), AccessDenied);
      await assert.rejects(denied.apply(suspend), AccessDenied);
    }
    assert.equal(await admin.apply({ ...suspend, target: owner }), false);
    assert.equal(await admin.apply({ ...suspend, confirmed: 'no' }), false);
    assert.equal(await admin.apply({ ...suspend, action: 'promote' }), false);
    assert.deepEqual((await Promise.all([admin.apply(suspend), admin.apply(suspend)])).sort(), [false, true]);
    assert.ok((await users.findOne({ _id: target }))?.suspendedAt);
    assert.ok(await admin.apply({ ...suspend, action: 'restore', version: '2' }));
    assert.ok(await admin.apply({ ...suspend, action: 'revoke', version: '3' }));
    const updated = await users.findOne({ _id: target });
    assert.equal(updated?.suspendedAt, null);
    assert.equal(updated?.tokenVersion, 4);
    assert.deepEqual(updated?.adminHistory?.map(row => row.action), ['suspend', 'restore', 'revoke']);
    assert.equal(await admin.apply({ action: 'threshold', percent: '0' }), false);
    assert.ok(await admin.apply({ action: 'threshold', percent: '95' }));
    assert.equal(await admin.apply({ action: 'report', month, usd: '-1' }), false);
    assert.ok(await admin.apply({ action: 'report', month, usd: '0.5' }));
    await db.collection('research_usage').insertOne({ month, model, estimate: 103, state: 'quota' });
    const info = await admin.dashboard();
    assert.equal(info.percent, 95);
    const row = info.history[0]!;
    assert.equal(row.models.find(r => r._id.model === model)?.quota, 1);
    assert.equal(row.reported, 500000);
    assert.equal(row.difference, row.unknown ? null : 500000 - row.estimate);
    assert.doesNotMatch(JSON.stringify(info), /@example.org|passwordHash/);
    assert.ok(info.audit.some(item => item.action === 'threshold'));
    await users.updateOne({ _id: owner }, { $set: { suspendedAt: at } });
    await assert.rejects(admin.dashboard(), AccessDenied);
  } finally {
    await db.collection('research_usage').deleteMany({ model });
    await users.deleteMany({ _id: { $in: userIds } });
    await settings.deleteMany({ _id: { $in: [month, 'threshold'] }, 'adminHistory.by': owner });
  }
});
