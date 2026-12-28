import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { BSON, MongoClient, ObjectId } from 'mongodb';
import { resetLocalData, validateResetOptions } from '../src/application/reset-local-data.ts';
import { assertMongoTestUri } from './mongo-test-uri.ts';

const options = {
  uri: 'mongodb://127.0.0.1:27017/gradreach_test',
  root: tmpdir(), allowReset: 'true', nodeEnv: 'development', yes: true, dryRun: false,
};

test('reset requires explicit opt-in and confirmation, including when safety settings are missing', () => {
  const { allowReset: _, ...unset } = options;
  assert.throws(() => validateResetOptions(unset));
  for (const allowReset of ['', 'false', 'TRUE', '1', 'true ']) {
    assert.throws(() => validateResetOptions({ ...options, allowReset }));
  }
  assert.throws(() => validateResetOptions({ ...options, nodeEnv: 'production' }));
  assert.throws(() => validateResetOptions({ ...options, yes: false }));
  assert.doesNotThrow(() => validateResetOptions({ ...options, yes: false, dryRun: true }));
});

test('reset refuses production database names from either the URI or database override', () => {
  for (const name of ['prod', 'GradReach_PROD', 'production-data']) {
    assert.throws(() => validateResetOptions({ ...options, uri: 'mongodb://127.0.0.1/' + name }));
    assert.throws(() => validateResetOptions({ ...options, databaseName: name }));
  }
  assert.throws(() => validateResetOptions({ ...options, uri: 'mongodb://127.0.0.1/%70rod' }));
});

// This destructive proof has a separate opt-in and refuses credentials, remote hosts,
// connection options, and any database already containing a collection.
test('reset previews without writes, backs up BSON and preview files, and preserves private settings', {
  skip: process.env.RUN_RESET_INTEGRATION !== 'true' && 'Requires an empty disposable loopback MongoDB and RUN_RESET_INTEGRATION=true',
}, async (t) => {
  const uri = process.env.MONGODB_TEST_URI ?? '';
  if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/gradreach_test$/.test(uri)) throw new Error('Expected disposable loopback gradreach_test');
  assertMongoTestUri(uri);
  const client = new MongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 3000 });
  t.after(() => client.close());
  const db = client.db();
  const hello = await db.admin().command({ hello: 1 });
  assert.ok(!hello.setName && !hello.msg, 'Standalone test instance required');
  assert.deepEqual(await db.listCollections().toArray(), []);

  const root = await mkdtemp(join(tmpdir(), 'gradreach-reset-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const previews = ['private-data', 'outputs', 'reports'].map((dir) => dir + '/discovery-previews/report.json');
  const protectedFiles = ['.env', 'private.profile.json', 'private-data/gmail-token.json', 'private-data/backups/old', 'outputs/unrelated.txt', 'outputs/discovery-previews/.env', 'reports/discovery-previews/gmail-token.json'];
  for (const path of [...previews, ...protectedFiles]) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), JSON.stringify({ path }));
  }
  const document = { _id: new ObjectId(), checkedAt: new Date('2026-10-20T00:00:00Z') };
  await db.collection('discovery_leads').insertOne(document);
  await db.createCollection('empty_collection');
  const names = ['discovery_leads', 'empty_collection'];
  const args = { ...options, uri, root };

  const plan = await resetLocalData({ ...args, dryRun: true, yes: false });
  assert.equal(plan.dryRun, true);
  assert.deepEqual(await readdir(join(root, 'private-data/backups')), ['old']);
  assert.deepEqual(await db.collection('discovery_leads').findOne(), document);
  assert.deepEqual((await db.listCollections().toArray()).map((item) => item.name).sort(), names);
  for (const path of previews) assert.equal(await readFile(join(root, path), 'utf8'), JSON.stringify({ path }));

  // A regular file in place of the backup directory forces a write failure
  // even on Windows or when the test runs with elevated permissions.
  const backups = join(root, 'private-data/backups');
  await rename(backups, backups + '.old');
  await writeFile(backups, 'blocked');
  await assert.rejects(resetLocalData(args));
  assert.deepEqual(await db.collection('discovery_leads').findOne(), document);
  assert.deepEqual((await db.listCollections().toArray()).map((item) => item.name).sort(), names);
  for (const path of previews) assert.equal(await readFile(join(root, path), 'utf8'), JSON.stringify({ path }));
  await rm(backups);
  await rename(backups + '.old', backups);

  const result = await resetLocalData(args);
  assert.ok(result.backupPath);
  assert.equal(result.dryRun, false);
  assert.deepEqual(result.collectionsBackedUp.sort(), names);
  assert.deepEqual(result.collectionsDropped.sort(), names);
  assert.equal(result.remainingCollectionCount, 0);
  assert.deepEqual(await db.listCollections().toArray(), []);
  const manifest: Record<string, string> = JSON.parse(await readFile(join(result.backupPath, 'mongo', 'collections.json'), 'utf8'));
  assert.deepEqual(Object.values(manifest).sort(), names);
  for (const [filename, name] of Object.entries(manifest)) {
    const snapshot: string = await readFile(join(result.backupPath, 'mongo', filename), 'utf8');
    assert.deepEqual(BSON.EJSON.parse(snapshot), name === 'empty_collection' ? [] : [document]);
  }
  for (const path of previews) {
    assert.equal(await readFile(join(result.backupPath, 'files', path), 'utf8'), JSON.stringify({ path }));
    await assert.rejects(readFile(join(root, path)), { code: 'ENOENT' });
  }
  for (const path of protectedFiles) assert.equal(await readFile(join(root, path), 'utf8'), JSON.stringify({ path }));
});
