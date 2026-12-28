import type { DiscoveryRun } from '../application/automatic-discovery.ts';

export type DiscoveryFreshness = 'all' | 'last' | 'week';
export type DiscoveryItemKind = 'lead' | 'professor';

/** Only IDs recorded as newly saved by a run are presented as new. */
export function savedIdsForRun(run: DiscoveryRun, kind: DiscoveryItemKind): string[] {
  if (kind === 'professor') return run.savedProfessorIds ?? [];
  return run.savedLeadIds ?? (run.resultDiagnostics ?? []).flatMap((diagnostic) =>
    (diagnostic.savedRecords ?? []).filter((record) => record.kind === 'qualified_lead').map((record) => record.id));
}

export function discoveryFreshness(runs: DiscoveryRun[], kind: DiscoveryItemKind, now = Date.now()) {
  const completed = runs.filter((run) => run.runKind !== 'batch' && run.state !== 'running' && Number.isFinite(Date.parse(run.startedAt)))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  const latestTopLevel = runs.filter((run) => run.state !== 'running' && Number.isFinite(Date.parse(run.startedAt)) && (run.runKind === 'batch' || !run.slotId || run.slotId === run.id))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];
  const latestRuns = latestTopLevel?.runKind === 'batch'
    ? completed.filter((run) => run.slotId === latestTopLevel.id)
    : latestTopLevel ? [latestTopLevel] : [];
  const lastIds = new Set(latestRuns.flatMap((run) => savedIdsForRun(run, kind)));

  const timestamps = new Map<string, string>();
  const weekIds = new Set<string>();
  for (const run of completed) {
    const timestamp = run.completedAt && Number.isFinite(Date.parse(run.completedAt)) ? run.completedAt : run.startedAt;
    const elapsed = now - Date.parse(timestamp);
    for (const id of savedIdsForRun(run, kind)) {
      if ((latestRuns.includes(run) || (elapsed >= 0 && elapsed <= 7 * 24 * 60 * 60 * 1000)) && !timestamps.has(id)) timestamps.set(id, timestamp);
      if (elapsed >= 0 && elapsed <= 7 * 24 * 60 * 60 * 1000) weekIds.add(id);
    }
  }
  return { timestamps, weekIds, lastIds };
}

export function matchesDiscoveryFreshness(id: string, selection: string | undefined, freshness: ReturnType<typeof discoveryFreshness>): boolean {
  if (selection === 'last') return freshness.lastIds.has(id);
  if (selection === 'week') return freshness.weekIds.has(id);
  return true;
}

export function formatDiscoveryTimestamp(timestamp: string): string | undefined {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return undefined;
  return `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 16)} UTC`;
}
