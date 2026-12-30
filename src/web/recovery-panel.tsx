'use client';

import { useEffect, useState } from 'react';
import { recovery, type RecoveryState } from './recovery.ts';
import { ui } from './ui-classes.ts';

function useOffline() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return offline;
}

export function ConnectionNotice() {
  const offline = useOffline();
  return offline ? <aside role="status" className="bg-green-dark px-4 py-3 text-center text-sm text-white">
    You’re offline. Reconnect before submitting changes.{' '}
    <button className="font-semibold underline" onClick={() => location.reload()}>Reload page</button>
  </aside> : null;
}

export function RecoveryPanel({ state, retry, retryPath = '/workspace', reference }: {
  state: RecoveryState;
  retry?: () => void;
  retryPath?: '/login' | '/workspace';
  reference?: string | undefined;
}) {
  const offline = useOffline();
  const [label, title, advice] = recovery[offline && state === 'error' ? 'offline' : state];
  const access = state === 'unauthorized' || state === 'forbidden' || state === 'session-expired';
  const retryable = !access && state !== 'missing';
  return <main className="mx-auto grid min-h-[75svh] max-w-xl content-center px-5 py-12">
    <a href="/" className="mb-6 inline-flex items-center gap-2 self-start font-display text-xl font-extrabold text-green-dark no-underline">
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-green text-white">G</span>GradReach
    </a>
    <section className={ui.panel}>
      <p className={ui.privateLabel}>{label}</p>
      <h1 className={ui.pageTitle}>{title}</h1>
      <p className={ui.pageDescription}>{advice}</p>
      {reference && <p className={ui.note}>Support reference <code>{reference}</code></p>}
      <div className={ui.actions}>
        {retryable && (retry
          ? <button className={ui.primaryButton} onClick={() => retry()}>Try again</button>
          : <a className={ui.primaryButton} href={retryPath}>Try again</a>)}
        {!access && <a className={retryable ? ui.secondaryButton : ui.primaryButton} href="/">Home</a>}
        {(!retryable || retry) && <a className={access ? ui.primaryButton : ui.secondaryButton} href="/login">Sign in</a>}
        {access && <a className={ui.secondaryButton} href="/workspace">Workspace</a>}
        <button className="px-2 text-sm font-semibold text-green underline" onClick={() => history.length > 1 ? history.back() : location.assign('/')}>Back</button>
      </div>
    </section>
  </main>;
}
