import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { assertMongoTestUri, getEnabledMongoTestUri } from './mongo-test-uri.ts';
import { buildReport, dailyReport, reportRange, reportRows, saveReport, loadReport, history } from '../src/infrastructure/monitor-reports.ts';

const uri = getEnabledMongoTestUri({ enabled: process.env.RUN_MONGODB_INTEGRATION, uri: process.env.MONGODB_TEST_URI });
test('owner reports count actions, show unknown charges, retain snapshots and exclude identifiers from Telegram', {
  skip: !uri && 'Requires disposable MongoDB',
}, async t => {
  assertMongoTestUri(uri!);
  const client = await MongoClient.connect(uri!);
  t.after(() => client.close());
  const db = client.db();
  const userId = randomUUID();
  const zone = 'Africa/Lagos';
  const date = '8127-01-11';
  const period = reportRange(date, date, zone)!;
  const at = period.start;
  const marker = randomUUID();
  const names = ['monitor_events', 'auth_audit_logs', 'research_usage', 'workspace_discovery_job_runs', 'extraction_pages'];
  const dailyId = 'daily-' + date + '-' + encodeURIComponent(zone);
  assert.equal(await loadReport(db, dailyId), null);
  const id = randomUUID();
  const snapshots = db.collection<{ _id: string }>('monitor_reports');
  try {
    await db.collection('monitor_events').insertMany([
      { marker, userId, at, category: 'http', status: 'failed' },
      { marker, userId, at: period.end, category: 'http', status: 'failed' },
      { marker, userId, at: period.previousStart, category: 'http', status: 'success' },
    ]);
    await db.collection('auth_audit_logs').insertMany([0, 1].map(() => ({ marker, userId, createdAt: at, action: 'login_success' })));
    await db.collection('research_usage').insertOne({ marker, updatedAt: at, estimate: null });
    await db.collection('workspace_discovery_job_runs').insertOne({ marker, updatedAt: at, run: { counts: { searches: 5, professorsSaved: 1 } } });
    await db.collection('extraction_pages').insertOne({ marker, accountId: userId, sourceUrl: 'https://example.test', updatedAt: at, scholarships: [{}] });
    const result = await buildReport(db, period, at);
    assert.equal(result.current.active, 1);
    assert.equal(result.current.failed, 1);
    assert.equal(result.previous.success, 1);
    assert.equal(result.current.searches, 5);
    assert.equal(result.current.professors, 1);
    assert.equal(result.current.scholarships, 1);
    assert.equal(reportRows(result).find(item => item.key === 'cost')?.current, 'Unpriced');
    await saveReport(db, result, id);
    assert.equal((await loadReport(db, id))?.current.failed, 1);
    const text = await dailyReport(db, at, zone);
    assert.ok(!text.includes(userId) && text.includes('Unpriced'));
    await db.collection('monitor_events').deleteMany({ marker });
    assert.equal(await dailyReport(db, at, zone), text);
    assert.ok((await history(db)).some(item => item._id === dailyId));
  } finally {
    await Promise.all(names.map(name => db.collection(name).deleteMany({ marker })));
    await snapshots.deleteMany({ _id: { $in: [dailyId, id] } });
  }
});
