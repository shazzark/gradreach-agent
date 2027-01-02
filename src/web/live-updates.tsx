'use client';

import { StudioIcon } from './studio-icon.tsx';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { io } from 'socket.io-client';
import type { LiveRun } from '../domain/live-run.ts';
import { startLiveFeed } from './live-run-feed.ts';
import { liveRunResultsUrl } from './live-run-results-url.ts';
import { ui } from './ui-classes.ts';

const LiveContext = createContext({ track: (_change: number) => {}, stop: () => {} });

export function useSearchPending(pending: boolean) {
  const { track } = useContext(LiveContext);
  useEffect(() => {
    if (!pending) return;
    track(1);
    return () => track(-1);
  }, [pending, track]);
}

export function OpportunitySearchButton({ children, disabled }: { children: ReactNode; disabled?: boolean }) {
  const { pending } = useFormStatus();
  useSearchPending(pending);
  return <button type="submit" disabled={disabled || pending} className={ui.primaryButton}>
    {pending ? 'Searching with Gemini…' : children}
  </button>;
}

export function useStopLiveUpdates() {
  return useContext(LiveContext).stop;
}

const progress = new Map([
  ['starting', 'Preparing search'], ['searching', 'Searching the web'],
  ['fetching_pages', 'Checking sources'], ['saving_candidates', 'Saving results'],
  ['persisting_checks', 'Saving evidence checks'],
]);

function label(run: LiveRun) {
  if (run.state === 'running') return progress.get(run.stage) ?? 'In progress';
  return { completed: 'Complete', partial: 'Some sources could not be checked', failed: 'Search stopped' }[run.state];
}

function LatestMatches({ id, saved }: { id: string; saved: number }) {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    const request = new AbortController();
    void fetch('/api/live-runs/' + id + '?preview=1', { cache: 'no-store', signal: request.signal })
      .then(async response => response.ok ? response.json() : [])
      .then(value => { if (!request.signal.aborted && Array.isArray(value)) setNames(value); })
      .catch(() => { /* The full results link remains available. */ });
    return () => request.abort();
  }, [id, saved]);
  return names.length ? <p className="mt-1 max-w-xl break-words text-sm">Just found · {names.join(' · ')}</p> : null;
}

export function LiveUpdates({ children, navigation }: { children: ReactNode; navigation: ReactNode }) {
  const router = useRouter();
  const refresh = useEffectEvent(() => router.refresh());
  const feed = useRef<ReturnType<typeof startLiveFeed> | null>(null);
  const [runs, setRuns] = useState<LiveRun[]>([]);
  const pending = useRef(0);
  const [controls] = useState(() => ({
    track(change: number) {
      pending.current += change;
      feed.current?.setPending(pending.current > 0);
    },
    stop: () => feed.current?.stop(),
  }));

  useEffect(() => {
    const socket = io({
      transports: ['websocket'], autoConnect: false, forceNew: true,
      reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 15000, randomizationFactor: 0.5,
    });
    const current = startLiveFeed(socket, setRuns, refresh);
    feed.current = current;
    current.setPending(pending.current > 0);
    window.addEventListener('focus', current.probe);
    window.addEventListener('online', current.probe);
    socket.connect();
    return () => {
      window.removeEventListener('focus', current.probe);
      window.removeEventListener('online', current.probe);
      feed.current = null;
      current.stop();
    };
  }, []);

  return <LiveContext.Provider value={controls}>
    <ActivityContext.Provider value={{ runs, dismiss: async id => Boolean(await feed.current?.dismiss(id)) }}>
      {navigation}
    </ActivityContext.Provider>
    {children}
  </LiveContext.Provider>;
}

const ActivityContext = createContext<{ runs: LiveRun[]; dismiss(id: string): Promise<boolean> }>({
  runs: [], dismiss: async () => false,
});

export function SearchActivity() {
  const { runs, dismiss } = useContext(ActivityContext);
  const panel = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = runs.filter(run => run.state === 'running');
  const finished = runs.filter(run => run.state !== 'running' && run.unread);

  async function markRead(entries: LiveRun[]) {
    setBusy(true);
    setError(false);
    for (const entry of entries) {
      if (!await dismiss(entry.id)) { setError(true); break; }
    }
    setBusy(false);
  }

  return <>
    <button type="button" aria-label="Search activity" title="Search activity" aria-haspopup="dialog"
      className="relative flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full hover:bg-paper"
      onClick={() => panel.current?.showModal()}>
      <StudioIcon name="bell"/>
      {active.length > 0 ? <span className="rounded-full bg-green-soft px-2 text-xs font-semibold text-green-dark max-lg:absolute max-lg:right-0 max-lg:top-0 max-lg:bg-green max-lg:p-1"><span className="max-lg:hidden">Searching…</span></span>
        : finished.length > 0 && <span className="absolute right-0 top-0 rounded-full bg-[#ffcb83] px-1.5 text-xs font-bold text-[#26332a]">{finished.length}</span>}
    </button>
    <span role="status" className="sr-only">{active.length} searches running, {finished.length} unread search updates</span>
    <dialog ref={panel} aria-label="Search activity" className="studio-dialog">
      <header className="flex items-center justify-between border-b border-line p-5">
        <h2 className="text-xl font-semibold">Search activity</h2>
        <button className="grid size-11 place-items-center rounded-full bg-paper" onClick={() => panel.current?.close()} aria-label="Close activity"><StudioIcon name="close"/></button>
      </header>
      <div className="space-y-4 overflow-y-auto p-5">
        {!active.length && !finished.length && <p className={ui.note}>You’re caught up. Live searches and new results will appear here.</p>}
        {finished.length > 0 && <button disabled={busy} className={ui.secondaryButton} onClick={() => markRead(finished)}>Mark all as read</button>}
        {error && <p role="alert" className={ui.warning}>Couldn’t update activity. Try again.</p>}
        {[...active,...finished].map(run => <article key={run.id} className="rounded-2xl border border-line p-4 text-sm">
          <h3 className="font-bold">{run.kind === 'professor' ? 'Professors' : 'Programs and funding'}</h3>
          <p className="my-1">{label(run)}</p>
          {run.state === 'failed' && !run.scanned ? <p className="text-muted">No pages were scanned. Open the run for details.</p>
            : <p className="text-muted">{run.searched} searches · {run.scanned} scanned · {run.saved} saved</p>}
          {run.state === 'running' && run.saved > 0 && <LatestMatches id={run.id} saved={run.saved}/>}
          <div className="mt-2 flex items-center justify-between">
            <a className="font-semibold text-green underline" href={liveRunResultsUrl(run)}>{run.saved ? 'View results' : 'View run'}</a>
            {run.state !== 'running' && <button disabled={busy} className="min-h-11 px-2 font-medium" onClick={() => markRead([run])}>Mark as read</button>}
          </div>
        </article>)}
      </div>
      <a href="/inbox" className="block border-t border-line p-5 font-semibold text-green">Reminders &amp; support →</a>
    </dialog>
  </>;
}
