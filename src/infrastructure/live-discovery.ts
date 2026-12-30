import { createHash } from 'node:crypto';
import type { Db } from 'mongodb';
import { manualSearchLeaseMs, type LiveRun } from '../domain/live-run.ts';
import { workspaceCollection } from './workspace-collection.ts';

interface SnapshotDocument {
  _id: string;
  run: {
    system?: string;
    trigger?: string;
    state: LiveRun['state'];
    progressStage?: string;
    counts?: { searches?: number; results?: number; saved?: number };
  };
  liveReadAt?: Date;
  updatedAt?: Date;
}

const stages = ['starting', 'searching', 'fetching_pages', 'saving_candidates', 'persisting_checks'];
const terminal = ['completed', 'partial', 'failed'];
const visible = {
  'run.system': { $in: [null, 'opportunity'] },
  'run.state': { $in: ['running', ...terminal] },
};
const projection = {
  updatedAt: 1, 'run.trigger': 1,
  'run.system': 1, 'run.state': 1, 'run.progressStage': 1, liveReadAt: 1,
  'run.counts.searches': 1, 'run.counts.results': 1, 'run.counts.saved': 1,
};

function opaqueId(userId: string, key: string): string {
  return createHash('sha256').update(JSON.stringify([userId, key])).digest('hex');
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1000 ? value : 0;
}

function snapshot(userId: string, document: SnapshotDocument): LiveRun {
  const { run } = document;
  const kind = run.system === 'opportunity' ? 'opportunity' : 'professor';
  const state = run.state;
  const searched = count(run.counts?.searches);
  const scanned = count(run.counts?.results);
  const saved = count(run.counts?.saved);
  const active = state === 'running';
  const stageIndex = kind === 'opportunity' ? 1 : Math.max(0, stages.indexOf(run.progressStage ?? ''));
  const unread = !active && !document.liveReadAt;
  // Counters advance before stages repeat. Terminal and receipt transitions
  // outrank the three bounded counters even for same-millisecond writes.
  const seq = active ? (searched + scanned + saved) * 10 + stageIndex : 30_010 + (unread ? 0 : 1);
  return {
    id: opaqueId(userId, document._id), kind, state, stage: active ? stages[stageIndex]! : state,
    searched, scanned, saved, seq, unread,
  };
}

async function recent(db: Db, userId: string) {
  const runs = workspaceCollection<SnapshotDocument>(db, 'discovery_job_runs', userId);
  return runs.find(visible, { projection }).sort({ updatedAt: -1, _id: -1 }).limit(20).toArray();
}

async function visibleDocuments(db: Db, userId: string): Promise<SnapshotDocument[]> {
  const runs = workspaceCollection<SnapshotDocument>(db, 'discovery_job_runs', userId);
  const active = await runs.find({ ...visible, 'run.state': 'running' }, { projection })
    .sort({ updatedAt: -1, _id: -1 }).limit(20).toArray();
  // Match the manual discovery lease. Compare the last write atomically so a
  // heartbeat or completion racing this snapshot wins. Never replay paid work.
  const now = new Date();
  for (const item of active) {
    if ((item.run.trigger !== 'manual' && item.run.system !== 'opportunity') || !(item.updatedAt instanceof Date) || now.getTime() - item.updatedAt.getTime() < manualSearchLeaseMs) continue;
    if (item.run.system !== undefined && item.run.system !== 'opportunity') continue;
    const opportunity = item.run.system === 'opportunity';
    await runs.updateOne({ _id: item._id, updatedAt: item.updatedAt, 'run.state': 'running' }, {
      $set: { 'run.state': 'failed', 'run.completedAt': now.toISOString(), updatedAt: now,
        ...(opportunity ? {} : { 'run.failureCode': 'worker_interrupted' }) },
      ...(opportunity ? { $addToSet: { 'run.stopReasons': 'worker_interrupted' } } : {}),
    });
  }
  // Read recent records last so a concurrent completion wins over the active copy.
  const latest = await recent(db, userId);
  const keys = new Set(latest.map(item => item._id));
  // MongoDB $in also matches array fields. Fail closed on malformed records.
  return [...latest, ...active.filter(item => !keys.has(item._id))].filter(({ run }) =>
    (run.system === undefined || run.system === 'opportunity') &&
    (run.state === 'running' || terminal.includes(run.state)));
}

export async function readLiveRuns(db: Db, userId: string): Promise<LiveRun[]> {
  return (await visibleDocuments(db, userId)).map(item => snapshot(userId, item));
}

async function ownedRun(db: Db, userId: string, id: string) {
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return;
  return (await visibleDocuments(db, userId)).find(item => opaqueId(userId, item._id) === id);
}

/** Server-side lookup only. Raw storage keys never belong in the event payload. */
export async function resolveLiveRun(db: Db, userId: string, id: string): Promise<{ key: string; kind: LiveRun['kind'] } | undefined> {
  const owned = await ownedRun(db, userId, id);
  if (!owned) return;
  return { key: owned._id, kind: owned.run.system === 'opportunity' ? 'opportunity' : 'professor' };
}

export async function markLiveRead(db: Db, userId: string, id: string): Promise<void> {
  const owned = await ownedRun(db, userId, id);
  if (!owned || !terminal.includes(owned.run.state)) return;
  // Store the receipt beside the run without bumping its discovery timestamp.
  await workspaceCollection<SnapshotDocument>(db, 'discovery_job_runs', userId).updateOne(
    { _id: owned._id, 'run.state': owned.run.state, liveReadAt: { $exists: false } },
    { $set: { liveReadAt: new Date() } },
  );
}

// Fetch display names only on an authenticated HTTP request, never on the socket.
export async function liveMatchNames(db: Db, userId: string, run: { key: string; kind: LiveRun['kind'] }) {
  type Saved = { kind: string; id: string };
  type Detail = { _id: string; run: {
    savedOpportunityIds?: string[]; resultDiagnostics?: Array<{ savedRecords?: Saved[] }>;
  } };
  const record = await workspaceCollection<Detail>(db, 'discovery_job_runs', userId).findOne({ _id: run.key });
  if (!record) return [];
  const ids = run.kind === 'opportunity' ? record.run.savedOpportunityIds ?? []
    : (record.run.resultDiagnostics ?? []).flatMap(row => (row.savedRecords ?? [])
      .filter(item => item.kind === 'qualified_lead').map(item => item.id));
  const names = await Promise.all(ids.slice(-3).map(async id => {
    if (typeof id !== 'string' || !id) return;
    if (run.kind === 'opportunity') {
      const collection = workspaceCollection<{ _id: string; opportunity: { name: string } }>(db, 'opportunities', userId);
      return (await collection.findOne({ _id: id }, { projection: { 'opportunity.name': 1 } }))?.opportunity.name;
    }
    const collection = workspaceCollection<{ _id: string; candidate: { professorName?: string } }>(db, 'discovery_leads', userId);
    return (await collection.findOne({ _id: id }, { projection: { 'candidate.professorName': 1 } }))?.candidate.professorName;
  }));
  return names.filter((name): name is string => typeof name === 'string').map(name => name.slice(0, 140));
}
