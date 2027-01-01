'use client';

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
  const [error, setError] = useState(false);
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

  const notices = runs.filter(run => run.state === 'running' || run.unread);
  return <LiveContext.Provider value={controls}>
    {navigation}
    <div role="status" aria-live="polite" aria-relevant="additions text" className="mx-auto max-h-52 overflow-y-auto max-w-[1280px] px-4 sm:px-6 lg:px-8">
      {notices.map(run => <div key={run.id} className="my-2 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 text-sm">
        <div className="mr-auto">
          <strong>{run.kind === 'professor' ? 'Professor search' : 'Programs and funding'} · {label(run)}</strong>
          <p className="m-0 text-muted">{run.searched} {run.searched === 1 ? 'search' : 'searches'} · {run.scanned} {run.scanned === 1 ? 'result' : 'results'} scanned · {run.saved} saved</p>
          {run.state === 'running' && run.saved > 0 && <LatestMatches id={run.id} saved={run.saved}/>}
        </div>
        <a className="font-semibold text-green underline" href={liveRunResultsUrl(run)}>View results</a>
        {run.state !== 'running' && <button type="button" className="p-2 font-semibold" onClick={async () => {
          setError(!await feed.current?.dismiss(run.id));
        }}>Dismiss</button>}
      </div>)}
      {error && <p className={ui.warning}>We couldn’t dismiss that notice. Please try again.</p>}
    </div>
    {children}
  </LiveContext.Provider>;
}
