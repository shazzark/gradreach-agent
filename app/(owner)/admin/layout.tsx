import type { ReactNode } from 'react';
import { sections } from '../../../src/infrastructure/monitor-query.ts';

export const metadata = { robots: { index: false, follow: false } };

export default function AdminLayout({children}:{children:ReactNode}) {
  const controls = Object.entries({...sections,mfa:'Two-step security'}).map(([key,label])=>
    <a className="rounded-xl px-3 py-2 hover:bg-white/15 focus:bg-white/15" key={key} href={'/admin/'+key}>{label}</a>);
  return <div className="grid min-w-0 gap-5 2xl:grid-cols-[12rem_minmax(0,1fr)]">
    <nav aria-label="Owner tools" className="flex min-w-0 flex-wrap items-center gap-1 rounded-2xl bg-[#103e33] p-2 text-sm text-white 2xl:sticky 2xl:top-24 2xl:max-h-[80vh] 2xl:flex-col 2xl:items-stretch 2xl:self-start 2xl:overflow-auto">
      <a className="rounded-xl px-3 py-2 font-semibold hover:bg-white/15" href="/admin">Overview</a>
      <a className="rounded-xl px-3 py-2 font-semibold hover:bg-white/15" href="/admin/reports">Reports</a>
      <a className="hidden rounded-xl px-3 py-2 hover:bg-white/15 sm:block 2xl:hidden" href="/admin/requests">Requests</a>
      <a className="hidden rounded-xl px-3 py-2 hover:bg-white/15 sm:block 2xl:hidden" href="/admin/incidents">Incidents</a>
      <div className="hidden flex-col gap-1 2xl:flex">{controls}</div>
      <details className="group ml-auto open:w-full 2xl:hidden">
        <summary className="cursor-pointer rounded-xl bg-white/10 px-3 py-2">All tools</summary>
        <div className="mt-2 grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-4">{controls}</div>
      </details>
    </nav>
    <div className="min-w-0">{children}</div>
  </div>;
}
