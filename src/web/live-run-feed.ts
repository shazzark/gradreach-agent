import type { LiveRun } from '../domain/live-run.ts';

/** Snapshot order comes from the server. Reads and terminal transitions never roll back. */
export function reconcileRuns(previous: LiveRun[], snapshot: LiveRun[]): LiveRun[] {
  const known = new Map(previous.map(run => [run.id, run]));
  const next = new Map<string, LiveRun>();
  for (const run of snapshot) {
    const old = next.get(run.id) ?? known.get(run.id);
    if (old && (run.seq < old.seq || (old.state !== 'running' && (run.state === 'running' || !old.unread)))) {
      next.set(run.id, old);
    } else {
      next.set(run.id, run);
    }
  }
  return [...next.values()];
}

type Socket = {
  on(event: 'runs', listener: (snapshot: LiveRun[]) => void): void;
  on(event: 'disconnect', listener: () => void): void;
  disconnect(): void;
};

export function startLiveFeed(socket: Socket, display: (snapshot: LiveRun[]) => void, refresh: () => void) {
  let runs: LiveRun[] = [];
  let synchronized = false;
  let pending = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let poll: AbortController | undefined;
  const lifetime = new AbortController();

  function apply(snapshot: LiveRun[]) {
    const next = reconcileRuns(runs, snapshot);
    const changed = next.some(run => {
      const old = runs.find(item => item.id === run.id);
      return old ? old.saved !== run.saved || old.state !== run.state : run.unread || run.state === 'running';
    });
    runs = next;
    display(runs);
    if (changed) refresh();
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    lifetime.abort();
    poll?.abort();
    socket.disconnect();
    display([]);
  }

  function schedule(probe = false) {
    if (stopped || synchronized || timer || poll) return;
    if (probe || pending || runs.some(run => run.state === 'running')) timer = setTimeout(read, 3000);
  }

  async function read() {
    timer = undefined;
    const request = new AbortController();
    poll = request;
    try {
      const response = await fetch('/api/live-runs', {
        cache: 'no-store', signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
      });
      if (request.signal.aborted) return;
      if (response.status === 401 || response.status === 403) return stop();
      if (response.ok) {
        const snapshot = await response.json();
        if (!request.signal.aborted && Array.isArray(snapshot)) apply(snapshot);
      }
    } catch {
      // Keep the last good snapshot during network failures.
    } finally {
      if (poll === request) {
        poll = undefined;
        schedule();
      }
    }
  }

  socket.on('runs', snapshot => {
    if (stopped || !Array.isArray(snapshot)) return;
    synchronized = true;
    clearTimeout(timer);
    timer = undefined;
    poll?.abort();
    poll = undefined;
    apply(snapshot);
  });
  socket.on('disconnect', () => {
    synchronized = false;
    schedule(true);
  });
  schedule(true);
  return {
    stop,
    probe: () => schedule(true),
    setPending(value: boolean) {
      pending = value;
      schedule();
    },
    async dismiss(id: string) {
      try {
        const response = await fetch('/api/live-runs', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }),
          signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(8000)]),
        });
        if (response.status === 401 || response.status === 403) stop();
        if (!response.ok || stopped) return false;
        runs = runs.map(run => run.id === id ? { ...run, unread: false } : run);
        display(runs);
        return true;
      } catch { return false; }
    },
  };
}
