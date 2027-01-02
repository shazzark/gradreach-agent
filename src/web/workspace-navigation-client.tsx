'use client';
import { Appearance } from './appearance.tsx';

import { AskGradReach } from './ask-gradreach.tsx';
import { StudioIcon } from './studio-icon.tsx';
import { SearchActivity, useStopLiveUpdates } from './live-updates.tsx';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { signOutAction } from '../../app/actions.ts';
import { activeGoal, isWorkspaceNavigationActive, workspaceGoals, workspaceNavigation } from './workspace-navigation.ts';

export function WorkspaceNavigation({ admin }: { admin: boolean }) {
  const stopUpdates = useStopLiveUpdates();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = activeGoal(pathname, params.get('view'));
  const [open, setOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const drawerTrigger = useRef<HTMLButtonElement>(null);
  const drawerClose = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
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

  useEffect(() => setDrawerOpen(false), [pathname, params]);
  useEffect(() => {
    if (!drawerOpen) return;
    drawerClose.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previousOverflow; };
  }, [drawerOpen]);

  function handleDrawerKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      setDrawerOpen(false);
      drawerTrigger.current?.focus();
    }
    if (event.key !== 'Tab' || !drawer.current) return;
    const focusable = Array.from(drawer.current.querySelectorAll<HTMLElement>('a, button:not([disabled])'));
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }

  const order = ['/discovery','/programs','/leads','/confirmed-professors','/drafts','/outreach','/inbox','/profile','/admin'];
  const toolLinks = workspaceNavigation.filter(item => item.href !== '/workspace' && (admin || item.href !== '/admin'))
    .sort((a,b) => order.indexOf(a.href) - order.indexOf(b.href));
  const tools = (close: () => void, compact = false) => toolLinks.map(({ href, label }) => {
    const active = !pathname.startsWith('/profile/usage') && isWorkspaceNavigationActive(pathname, href);
    return <Link key={href} href={href} onClick={close} aria-current={active ? 'page' : undefined} aria-label={compact ? label : undefined}
      title={compact ? label : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-ink no-underline hover:bg-paper aria-[current=page]:bg-green-soft ${compact ? 'justify-center' : ''}`}>
      <StudioIcon name={href}/>{!compact && label}
    </Link>;
  });

  return <><header className="studio-bar sticky top-0 z-40 border-b border-line bg-white">
    <div className="studio-top">
      <div className="flex items-center gap-2">
      <button ref={drawerTrigger} type="button" aria-label="Open navigation" aria-controls="mobile-navigation" aria-expanded={drawerOpen}
        onClick={() => setDrawerOpen(true)} className="grid min-h-11 min-w-11 place-items-center rounded-xl text-xl hover:bg-paper md:hidden">☰</button>
      <Link href="/workspace" aria-label="GradReach home" className="inline-flex items-center gap-2 justify-self-start font-display text-xl font-extrabold tracking-tight text-green-dark no-underline">
        <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-green text-white">G</span>
        <span className="hidden sm:inline">GradReach</span>
      </Link>
      </div>
      <nav aria-label="Goals" className="order-last col-span-full hidden justify-center rounded-full bg-paper p-1 md:order-none md:col-span-1 md:flex">
        {workspaceGoals.map(({ href, label }) => <Link key={href} href={href}
          aria-current={current === href ? 'page' : undefined}
          className={`flex min-h-10 flex-auto items-center justify-center whitespace-nowrap rounded-full px-2 text-[13px] font-semibold no-underline sm:px-5 sm:text-sm ${current === href ? 'bg-green-dark text-white' : 'text-ink hover:bg-green-soft'}`}>
          {label}
        </Link>)}
      </nav>
      <div className="flex items-center justify-end gap-1 sm:gap-2">
      <AskGradReach/><SearchActivity/>
      <div ref={menu} className="relative justify-self-end">
        <button ref={trigger} aria-label="Account" type="button" aria-expanded={open} aria-controls="account-tools"
          onClick={() => setOpen(!open)} className="flex min-h-11 items-center gap-2 rounded-full px-2 text-sm font-semibold hover:bg-paper">
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="10"/><circle cx="12" cy="9" r="3"/><path d="M5 19c1-6 13-6 14 0"/>
          </svg>
          <span className="hidden xl:inline">Account</span>
          <svg aria-hidden="true" className="hidden sm:block" width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m1 1 5 5 5-5"/></svg>
        </button>
        <div id="account-tools" hidden={!open} className="absolute right-0 top-full z-50 mt-2 max-h-[70dvh] w-64 overflow-auto rounded-2xl border border-line bg-white p-2 shadow-xl">
          <nav aria-label="Research tools and settings">
            <Link href="/profile/plan" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-ink no-underline hover:bg-paper">My plan</Link>
            <Link href="/profile/usage" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-ink no-underline hover:bg-paper">My usage</Link>
            {tools(() => setOpen(false))}
          </nav>
          <Appearance/>
          <form action={signOutAction} onSubmit={stopUpdates} className="mt-1 border-t border-line pt-1">
            <button type="submit" className="min-h-11 w-full rounded-xl px-3 text-left text-sm font-semibold text-red hover:bg-red-soft">Sign out</button>
          </form>
        </div>
      </div>
      </div>
    </div>
  </header>
    <aside id="workspace-sidebar" data-collapsed={sidebarCollapsed} className={`fixed bottom-0 left-0 top-[76px] z-30 hidden overflow-y-auto border-r border-line bg-white p-2 lg:block ${sidebarCollapsed ? 'w-[4.5rem]' : 'w-56'}`} aria-label="Research sidebar">
      <button type="button" aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!sidebarCollapsed}
        onClick={() => setSidebarCollapsed(!sidebarCollapsed)} className="mb-3 flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-xs font-semibold uppercase tracking-widest text-muted hover:bg-paper">
        {!sidebarCollapsed && 'Workspace'}<StudioIcon name="fold"/>
      </button>
      <nav aria-label="Research tools" className="grid gap-1">{tools(() => {}, sidebarCollapsed)}</nav>
    </aside>
    <div className={drawerOpen ? 'fixed inset-0 z-50 md:hidden' : 'hidden'}>
      <button type="button" tabIndex={-1} aria-label="Close navigation" onClick={() => setDrawerOpen(false)} className="absolute inset-0 bg-ink/50"/>
      <aside ref={drawer} id="mobile-navigation" role="dialog" aria-modal="true" aria-label="Navigation" onKeyDown={handleDrawerKeyDown}
        className="relative h-full w-[min(20rem,85vw)] overflow-y-auto bg-white p-4 shadow-xl">
        <div className="mb-4 flex items-center justify-between"><strong className="font-display text-lg">GradReach</strong>
          <button ref={drawerClose} type="button" onClick={() => { setDrawerOpen(false); drawerTrigger.current?.focus(); }} className="min-h-11 rounded-xl px-3 font-semibold hover:bg-paper">Close</button>
        </div>
        <nav aria-label="Mobile goals" className="grid gap-1 border-b border-line pb-3">
          {workspaceGoals.map(item => <Link key={item.href} href={item.href} onClick={() => setDrawerOpen(false)} aria-current={current === item.href ? 'page' : undefined}
            className="flex min-h-11 items-center rounded-xl px-3 font-semibold text-ink no-underline hover:bg-paper aria-[current=page]:bg-green-soft">{item.label}</Link>)}
        </nav>
        <nav aria-label="Mobile research tools" className="grid gap-1 pt-3">{tools(() => setDrawerOpen(false))}</nav>
      </aside>
    </div>
    <nav aria-label="Mobile quick navigation" className="studio-dock fixed z-40 grid grid-cols-5 md:hidden">
      {[...workspaceGoals, { href: '/profile', label: 'Profile' }, { href: '/discovery', label: 'Search' }].map(item => {
        const active = item.href.startsWith('/workspace') ? current === item.href : isWorkspaceNavigationActive(pathname, item.href);
        return <Link key={item.href} href={item.href} aria-current={active ? 'page' : undefined}
          className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl text-center text-[10px] leading-tight font-semibold no-underline ${active ? 'bg-[#ccf5d9] text-[#183c32]' : 'text-white'}`}><StudioIcon name={item.href}/>{item.label}</Link>;
      })}
    </nav>
  </>;
}
