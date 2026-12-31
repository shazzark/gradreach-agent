'use client';

import { useStopLiveUpdates } from './live-updates.tsx';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { signOutAction } from '../../app/actions.ts';
import { activeGoal, isWorkspaceNavigationActive, workspaceGoals, workspaceNavigation } from './workspace-navigation.ts';

export function WorkspaceNavigation() {
  const stopUpdates = useStopLiveUpdates();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = activeGoal(pathname, params.get('view'));
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  useEffect(() => setOpen(false), [pathname, params]);

  return <header className="sticky top-0 z-40 border-b border-line bg-white">
    <div className="mx-auto grid max-w-[1280px] grid-cols-[1fr_auto] items-center gap-y-2 px-4 py-3 sm:px-6 md:grid-cols-[1fr_auto_1fr] lg:px-8">
      <Link href="/workspace" className="inline-flex items-center gap-2 justify-self-start font-display text-xl font-extrabold tracking-tight text-green-dark no-underline">
        <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-green text-white">G</span>
        GradReach
      </Link>
      <nav aria-label="Goals" className="order-last col-span-full flex justify-center rounded-full bg-paper p-1 md:order-none md:col-span-1">
        {workspaceGoals.map(({ href, label }) => <Link key={href} href={href}
          aria-current={current === href ? 'page' : undefined}
          className={`flex min-h-10 flex-auto items-center justify-center whitespace-nowrap rounded-full px-2 text-[13px] font-semibold no-underline sm:px-5 sm:text-sm ${current === href ? 'bg-green-dark text-white' : 'text-ink hover:bg-green-soft'}`}>
          {label}
        </Link>)}
      </nav>
      <div ref={menu} className="relative justify-self-end">
        <button ref={trigger} type="button" aria-expanded={open} aria-controls="account-tools"
          onClick={() => setOpen(!open)} className="flex min-h-11 items-center gap-2 rounded-full px-2 text-sm font-semibold hover:bg-paper">
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="10"/><circle cx="12" cy="9" r="3"/><path d="M5 19c1-6 13-6 14 0"/>
          </svg>
          Account
          <svg aria-hidden="true" width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m1 1 5 5 5-5"/></svg>
        </button>
        <div id="account-tools" hidden={!open} className="absolute right-0 top-full z-50 mt-2 max-h-[70dvh] w-64 overflow-auto rounded-2xl border border-line bg-white p-2 shadow-xl">
          <nav aria-label="Research tools and settings">
            <Link href="/profile/plan" onClick={() => setOpen(false)} className="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-ink no-underline hover:bg-paper">My plan</Link>
            <Link href="/profile/usage" onClick={() => setOpen(false)} className="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-ink no-underline hover:bg-paper">My usage</Link>
            {workspaceNavigation.filter(item => item.href !== '/workspace').map(({ href, label }) => {
              const active = !pathname.startsWith("/profile/usage") && isWorkspaceNavigationActive(pathname, href);
              return <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={active ? 'page' : undefined}
                className="flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-ink no-underline hover:bg-paper aria-[current=page]:bg-green-soft">
                {label}
              </Link>;
            })}
          </nav>
          <form action={signOutAction} onSubmit={stopUpdates} className="mt-1 border-t border-line pt-1">
            <button type="submit" className="min-h-11 w-full rounded-xl px-3 text-left text-sm font-semibold text-red hover:bg-red-soft">Sign out</button>
          </form>
        </div>
      </div>
    </div>
  </header>;
}
