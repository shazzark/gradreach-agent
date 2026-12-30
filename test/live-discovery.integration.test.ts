import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { liveMatchNames, markLiveRead, readLiveRuns, resolveLiveRun } from '../src/infrastructure/live-discovery.ts';
import { createUserRepositories } from '../src/infrastructure/mongo-storage.ts';
import { workspaceCollection } from '../src/infrastructure/workspace-collection.ts';
import { assertMongoTestUri, getEnabledMongoTestUri } from './mongo-test-uri.ts';

const uri = getEnabledMongoTestUri({ enabled: process.env.RUN_MONGODB_INTEGRATION, uri: process.env.MONGODB_TEST_URI });

test('live discovery isolates opaque snapshots, progress, terminal notifications and durable receipts', {
  skip: !uri && 'Requires opt-in disposable MongoDB',
}, async t => {
  assertMongoTestUri(uri!);
  const client = await MongoClient.connect(uri!);
  const db = client.db();
  const alice = randomUUID();
  const bob = randomUUID();
  t.after(async () => {
    try {
      await db.collection('workspace_opportunities').deleteMany({ '_id.userId': alice });
      await db.collection('workspace_discovery_job_runs').deleteMany({ '_id.userId': { $in: [alice, bob] } });
    } finally {
      await client.close();
    }
  });
  const first = createUserRepositories(db, alice);
  const second = createUserRepositories(db, bob);
  const startedAt = '2027-02-01T00:00:00.000Z';
  const run = {
    id: 'discovery:country:private-country', country: 'private-country', taskName: 'private-task',
    startedAt, scheduledFor: startedAt, state: 'running' as const,
    counts: { searches: 0, results: 0, saved: 0, duplicates: 0, rejections: 0, fetchFailures: 0, inspected: 0, inspectionFailures: 0 },
  };
  await first.discoveryRuns.claim(run);
  assert.deepEqual(await readLiveRuns(db, bob), []);
  await second.discoveryRuns.claim(run);
  const [initial] = await readLiveRuns(db, alice);
  assert.ok(initial);
  assert.match(initial.id, /^[a-f0-9]{64}$/);
  assert.notEqual((await readLiveRuns(db, bob))[0]?.id, initial.id);
  assert.equal(initial.unread, false);
  assert.deepEqual(await resolveLiveRun(db, alice, initial.id), { key: run.id, kind: 'professor' });
  assert.equal(await resolveLiveRun(db, bob, initial.id), undefined);
  assert.equal(await resolveLiveRun(db, alice, run.id), undefined);
  await markLiveRead(db, alice, initial.id);
  await first.discoveryRuns.recordProgress(run.id, { ...run.counts, searches: 1 }, 'fetching_pages');
  const [searching] = await readLiveRuns(db, alice);
  assert.ok(searching && searching.seq > initial.seq);
  const counts = { ...run.counts, searches: 1, results: 3, saved: 2 };
  await first.discoveryRuns.recordProgress(run.id, counts, 'searching');
  const [progress] = await readLiveRuns(db, alice);
  assert.ok(progress && progress.seq > searching.seq);
  assert.deepEqual(progress, { id: initial.id, kind: 'professor', state: 'running', stage: 'searching',
    searched: 1, scanned: 3, saved: 2, seq: progress.seq, unread: false });
  await first.discoveryRuns.finish({ ...run, counts, state: 'completed' });
  await second.discoveryRuns.finish({ ...run, state: 'failed' });
  const [done] = await readLiveRuns(db, alice);
  assert.ok(done && done.seq > progress.seq && done.unread);
  assert.equal(done.state, 'completed');
  await markLiveRead(db, bob, done.id);
  await markLiveRead(db, alice, run.id);
  assert.deepEqual(await readLiveRuns(db, alice), [done]);
  assert.equal((await readLiveRuns(db, bob))[0]?.unread, true);
  await Promise.all([markLiveRead(db, alice, done.id), markLiveRead(db, alice, done.id)]);
  const reader = await MongoClient.connect(uri!);
  try {
    const [read] = await readLiveRuns(reader.db(), alice);
    assert.ok(read && read.seq > done.seq);
    assert.deepEqual(read, { ...done, unread: false, seq: read.seq });
  } finally {
    await reader.close();
  }
  const opportunity = {
    id: 'opportunity_private', system: 'opportunity' as const, state: 'running' as const, trigger: 'manual' as const,
    countries: ['private-country'], startedAt, sources: [], stopReasons: [],
    counts: { searches: 1, results: 2, saved: 1, duplicates: 0, rejected: 1, failures: 1, pagesFetched: 1, interestMatches: 1 },
  };
  await first.opportunityDiscoveryRuns.claim(opportunity);
  const savedId = 'opportunity-' + '1'.repeat(32);
  await workspaceCollection<{ _id: string; opportunity: { name: string } }>(db, 'opportunities', alice)
    .insertOne({ _id: savedId, opportunity: { name: 'Synthetic programme' } });
  await first.opportunityDiscoveryRuns.recordProgress({ ...opportunity, savedOpportunityIds: [savedId] });
  const preview = { key: opportunity.id, kind: 'opportunity' as const };
  assert.deepEqual(await liveMatchNames(db, alice, preview), ['Synthetic programme']);
  assert.deepEqual(await liveMatchNames(db, bob, preview), []);
  assert.doesNotMatch(JSON.stringify(await readLiveRuns(db, alice)), /Synthetic programme/);
  await first.opportunityDiscoveryRuns.finish({ ...opportunity, state: 'partial' });
  const [partial] = await readLiveRuns(db, alice);
  assert.ok(partial && partial.kind === 'opportunity' && partial.unread && partial.state === 'partial');
  assert.equal(partial.saved, 1);
  assert.deepEqual(await resolveLiveRun(db, alice, partial.id), { key: opportunity.id, kind: 'opportunity' });
  await markLiveRead(db, alice, partial.id);
  assert.equal((await readLiveRuns(db, alice))[0]?.unread, false);

  const history = workspaceCollection<{ _id: string; run: object; updatedAt: Date }>(db, 'discovery_job_runs', alice);
  await history.insertOne({ _id: 'old', run: { ...run, progressStage: 'private-stage' }, updatedAt: new Date(0) });
  for (let index = 0; index < 21; index++) {
    await history.insertOne({ _id: String(index), run: { ...run, state: 'failed' }, updatedAt: new Date(Date.now() + index) });
  }
  await history.insertOne({ _id: 'other', run: { system: 'other', state: 'running' }, updatedAt: new Date() });
  const snapshots = await readLiveRuns(db, alice);
  assert.equal(snapshots.length, 21);
  assert.equal(snapshots.filter(item => item.state === 'failed').length, 20);
  const old = snapshots.find(item => item.state === 'running');
  assert.ok(old && old.stage === 'starting');
  assert.deepEqual(await resolveLiveRun(db, alice, old.id), { key: 'old', kind: 'professor' });
  assert.equal(await resolveLiveRun(db, alice, partial.id), undefined);
  assert.ok(!JSON.stringify(snapshots).includes('private'));
  const abandoned = { ...opportunity, id: 'interrupted', savedOpportunityIds: [savedId] };
  await history.insertOne({ _id: abandoned.id, run: abandoned, updatedAt: new Date(0) });
  await history.insertOne({ _id: 'manual', run: { ...run, trigger: 'manual' }, updatedAt: new Date(0) });
  await readLiveRuns(db, bob);
  assert.equal((await first.discoveryRuns.get('manual'))?.state, 'running');
  await readLiveRuns(db, alice);
  assert.equal((await first.discoveryRuns.get('manual'))?.failureCode, 'worker_interrupted');
  const recovered = (await first.opportunityDiscoveryRuns.list()).find(item => item.id === abandoned.id);
  assert.equal(recovered?.state, 'failed');
  assert.deepEqual(recovered?.savedOpportunityIds, [savedId]);
  assert.ok(recovered?.stopReasons.includes('worker_interrupted'));
  assert.equal(await first.opportunityDiscoveryRuns.finish({ ...abandoned, state: 'completed' }), false);
  await assert.rejects(readLiveRuns(db, ' '), /Missing authenticated account/);
});
