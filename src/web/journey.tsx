'use client';

import Link from 'next/link';
import { useOptimistic, useState, useTransition } from 'react';
import { updateJourney } from './journey-actions.ts';
import { ui } from './ui-classes.ts';

const tasks = [
  ['deadline', 'Confirm the deadline on the official site'],
  ['requirements', 'Check eligibility and entry requirements'],
  ['documents', 'Gather transcripts and supporting documents'],
] as const;
const labels = { msc_program: 'MSc', scholarship: 'Scholarship', company_graduate_program: 'Graduate scheme' };
type Item = {
  id: string; name: string; institution: string; country: string; field: string;
  kind: keyof typeof labels; funding: boolean; date: string; reviewed: boolean;
  source: string; deadlineSource: string; reason: string; rank: number; rejected: boolean;
};
type Props = {
  items: Item[]; progress: { id: string; saved: boolean; started: boolean; done: string[] }[];
  view: 'find' | 'saved' | 'applications'; setup: boolean; fields: string[]; countries: string[]; today: string;
};

export function Journey({ items, progress, view, setup, fields, countries, today }: Props) {
  const [query, setQuery] = useState('');
  const [degree, setDegree] = useState(false);
  const [funding, setFunding] = useState(false);
  const [country, setCountry] = useState('');
  const [dated, setDated] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const [optimistic, toggle] = useOptimistic(progress, (entries, change: { id: string; task: string; checked: boolean }) =>
    entries.map(entry => entry.id !== change.id ? entry : {
      ...entry, done: change.checked ? [...entry.done, change.task] : entry.done.filter(key => key !== change.task),
    }));
  function change(...args: Parameters<typeof updateJourney>) {
    setError('');
    start(async () => {
      const [id, operation, task] = args;
      if (task && (operation === 'check' || operation === 'uncheck')) toggle({ id, task, checked: operation === 'check' });
      try { await updateJourney(...args); }
      catch { setError('Could not save your changes. Please try again.'); }
    });
  }
  const records = new Map(optimistic.map(p => [p.id, p]));
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const filtered = Boolean(words.length || country || degree || funding || dated);
  const rows = items.filter(item => {
    const entry = records.get(item.id);
    if (view === 'saved' ? !entry?.saved : view === 'applications' ? !entry?.started : item.rejected) return false;
    if (degree && item.kind !== 'msc_program') return false;
    if (funding && !item.funding && item.kind !== 'scholarship') return false;
    if (country && item.country !== country) return false;
    if (dated && (!item.date || item.date.slice(0,10) < today)) return false;
    const text = [item.name, item.institution, item.field, item.country, labels[item.kind]].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  }).sort((a,b) => (view === 'find' ? a.rank - b.rank : 0) ||
    (a.date || 'z').localeCompare(b.date || 'z'));
  const active = rows.find(item => {
    const entry = records.get(item.id);
    return entry?.started && tasks.some(([key]) => !entry.done.includes(key));
  }) ?? rows.find(item => !records.get(item.id)?.started);
  const next = active && records.get(active.id);
  const action = next?.started ? tasks.find(([key]) => !next.done.includes(key))?.[1] : 'Start a checklist';
  const chip = 'rounded-full border border-line px-4 py-2 text-sm font-semibold bg-white hover:border-green aria-pressed:bg-green-dark aria-pressed:text-white';
  const clear = () => { setQuery(''); setDegree(false); setFunding(false); setCountry(''); setDated(false); };
  return <main className="mx-auto max-w-6xl py-8 sm:py-12">
    <section className="mb-8">
      <p className={ui.privateLabel}>{view === 'find' ? 'Explore' : view === 'saved' ? 'Your shortlist' : 'Application planner'}</p>
      <h1 className="mb-3 mt-2 font-display text-3xl font-bold tracking-tight sm:text-5xl">
        {view === 'find' ? 'What are you aiming for?' : view === 'saved' ? 'Saved opportunities' : 'Your applications'}
      </h1>
      <p className={ui.pageDescription + ' mb-6'}>{view === 'find' ? 'Search your opportunities by subject, university or country.' :
        view === 'saved' ? 'Compare your picks and start a checklist for each one you want to pursue.' :
        'Track what you’ve checked. Submit each application on the official site.'}</p>
      <form role="search" onSubmit={e => { e.preventDefault(); document.getElementById('matches')?.focus(); }}
        className="flex gap-2 rounded-2xl border border-line bg-white p-2 shadow-soft focus-within:border-green">
        <input type="search" aria-label="Search your opportunities" placeholder={view === 'find' ? 'Try MSc biology Canada' : view === 'saved' ? 'Search saved items' : 'Search applications'}
          className="min-w-0 flex-1 px-3 outline-none" value={query} onChange={e => setQuery(e.target.value)}/>
        <button className={ui.primaryButton}>{view === 'find' ? 'Show matches' : 'Search'}</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className={chip} aria-pressed={degree} onClick={() => setDegree(!degree)}>MSc</button>
        {fields.slice(0,2).map(field => <button key={field} className={chip} aria-pressed={query === field}
          onClick={() => setQuery(query === field ? '' : field)}>{field}</button>)}
        <button className={chip} aria-pressed={funding} onClick={() => setFunding(!funding)}>Funding options</button>
        <select aria-label="Country" className={chip} value={country} onChange={e => setCountry(e.target.value)}>
          <option value="">All countries</option>
          {[...new Set([...countries,...items.map(i => i.country)])].filter(Boolean).map(c => <option key={c}>{c}</option>)}
        </select>
        {filtered && <button className="px-2 text-sm text-green underline" onClick={clear}>Clear filters</button>}
      </div>
      <details className="mt-3 text-sm text-muted"><summary className="cursor-pointer">More filters</summary>
        <label><input type="checkbox" checked={dated} onChange={e => setDated(e.target.checked)}/> Only upcoming deadlines</label>
      </details>
    </section>
    {error && <p role="alert" className={ui.warning}>{error}</p>}
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(270px,1fr)]">
      <section className="min-w-0">
        <div className={ui.cardTopline}>
          <h2 id="matches" tabIndex={-1} className="text-xl font-bold">{view === 'find' ? 'Your match feed' : view === 'saved' ? 'Compare opportunities' : 'Your checklists'}</h2>
          <Link href="/programs" className="text-sm font-semibold text-green underline">Explore programs →</Link>
        </div>
        <p className="mb-5 mt-1 text-sm text-muted" aria-live="polite">{rows.length} {rows.length === 1 ? 'opportunity' : 'opportunities'}{filtered ? ' matching your filters' : ''}</p>
        {!rows.length && <div className={ui.panel}>
          <h3 className={ui.sectionTitle}>{filtered ? 'No matches for these filters' : view === 'find' ? 'Find your first opportunity' : view === 'saved' ? 'Save a match to revisit it here' : 'Start a checklist from a match'}</h3>
          {filtered ? <button className={ui.secondaryButton} onClick={clear}>Clear filters</button> :
            view !== 'find' ? <Link href="/workspace" className={ui.primaryButton}>Find matches</Link> :
            <><p className="mb-4 text-muted">Search university pages for MSc programs or explore scholarship and graduate opportunities.</p>
            <Link className={ui.secondaryButton} href={setup ? '/profile' : '/discovery'}>{setup ? 'Add your preferences' : 'Search university pages'}</Link></>}
        </div>}
        <div className={ui.list}>{rows.map(item => {
          const entry = records.get(item.id);
          return <article key={item.id} id={'match-' + item.id} className={ui.panel + ' scroll-mt-20 break-words'}>
            <div className={ui.cardTopline}><span className={ui.privateLabel}>{labels[item.kind]} · {item.country}</span>
              <span className={ui.status}>{item.date ? (item.date.slice(0,10) < today ? 'Passed · ' : item.reviewed ? 'Due · ' : 'Check date · ') + item.date.slice(0,10) : 'Deadline unknown'}</span></div>
            <h3 className="mb-1 mt-4 text-xl font-bold leading-tight">{item.name}</h3>
            <p className="text-sm text-muted">{item.institution}</p>
            <p className="my-4 border-l-2 border-green pl-3 text-sm">{item.rejected ? 'Rejected during review.' : item.reason}</p>
            {entry?.started && <fieldset disabled={pending} className="grid gap-2 rounded-xl bg-paper p-4 text-sm">
              <legend className="px-1 font-semibold text-green-dark">{entry.done.length === tasks.length ? 'Checklist complete' : entry.done.length + ' of ' + tasks.length + ' steps complete'}</legend>
              <progress className="h-2 w-full accent-green" aria-label="Checklist progress" value={entry.done.length} max={tasks.length}/>
              {tasks.map(([key,label]) => <label key={key} className="flex items-start gap-2">
                <input className="mt-1 accent-green" type="checkbox" checked={entry.done.includes(key)}
                  onChange={e => change(item.id,e.target.checked ? 'check' : 'uncheck',key)}/>{label}</label>)}
            </fieldset>}
            <div className={ui.actions}>
              {entry?.started && view === 'saved' && <Link href={'/workspace?view=applications#match-' + encodeURIComponent(item.id)} className={ui.primaryButton}>Open application</Link>}
              {!entry?.started && <button disabled={pending} onClick={() => change(item.id,'start')} className={ui.primaryButton}>Start checklist</button>}
              <button disabled={pending} aria-pressed={!!entry?.saved} className={ui.secondaryButton}
                onClick={() => change(item.id,entry?.saved ? 'unsave' : 'save')}>{entry?.saved ? 'Unsave' : 'Save'}</button>
              {item.source && <a className="text-sm text-green underline" href={item.source}>Official page ↗</a>}
              {item.deadlineSource && item.deadlineSource !== item.source && <a className="text-sm text-green underline" href={item.deadlineSource}>Deadline source ↗</a>}
            </div>
          </article>;
        })}</div>
      </section>
      <aside className="rounded-2xl bg-green-dark p-6 text-white lg:sticky lg:top-24">
        <h2 className="text-sm font-semibold text-emerald-200">Next best step</h2>
        <p className="my-4 text-2xl font-bold leading-tight">{setup ? 'Complete your applicant profile' : active ? action : 'Explore more opportunities'}</p>
        {active && !setup && <p className="mb-5 text-sm text-emerald-50">{active.name}</p>}
        <Link className="inline-block rounded-xl bg-white px-4 py-3 font-semibold text-green-dark" href={setup ? '/profile' : active ? '#match-' + active.id : '/programs'}>
          {setup ? 'Edit profile' : active ? 'Go to match' : 'Browse programs'} →</Link>
      </aside>
    </div>
  </main>;
}
