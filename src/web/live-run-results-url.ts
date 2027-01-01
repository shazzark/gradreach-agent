import type { LiveRun } from '../domain/live-run.ts';

export function liveRunResultsUrl(run: Pick<LiveRun, 'id' | 'kind'>) {
  const id = encodeURIComponent(run.id);
  return run.kind === 'professor' ? `/discovery/runs/${id}` : `/programs?state=discovered&run=${id}`;
}
