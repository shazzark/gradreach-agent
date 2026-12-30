'use client';

import { ui } from './ui-classes.ts';

export function RecoveryPanel({ missing = false, retry }: { missing?: boolean; retry?: () => void }) {
  return <main className="mx-auto grid min-h-[75svh] max-w-xl content-center px-5 py-12">
    <a href="/" className="mb-6 inline-flex items-center gap-2 self-start font-display text-xl font-extrabold text-green-dark no-underline">
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-green text-white">G</span>GradReach
    </a>
    <section className={ui.panel}>
      <p className={ui.privateLabel}>{missing ? '404 · Page not found' : 'Something went wrong'}</p>
      <h1 className={ui.pageTitle}>{missing ? 'We couldn’t find this page' : 'This page couldn’t load'}</h1>
      <p className={ui.pageDescription}>{missing ? 'Check the link or return home to continue your search.' :
        'Try again or go back to the last page you visited.'}</p>
      <div className={ui.actions}>
        {!missing && <button className={ui.primaryButton} onClick={() => retry ? retry() : location.reload()}>Try again</button>}
        <a className={missing ? ui.primaryButton : ui.secondaryButton} href="/">Home</a>
        <a className={ui.secondaryButton} href="/login">Sign in</a>
        <button className="px-2 text-sm font-semibold text-green underline" onClick={() => history.length > 1 ? history.back() : location.assign('/')}>Back</button>
      </div>
    </section>
  </main>;
}
