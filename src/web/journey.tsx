'use client';

import { ApplicationSteps } from './application-steps.tsx';
import { StudyBanner } from './study-banner.tsx';
import Link from 'next/link';
import { useOptimistic, useState, useTransition } from 'react';
import { JourneyPlanner } from './journey-planner.tsx';
import { applicationStages, planReminder } from '../domain/application-plan.ts';
import type { JourneyItem } from '../infrastructure/mongo-storage.ts';
import { updateJourney } from './journey-actions.ts';
import { ui } from './ui-classes.ts';

import { discoverOpportunitiesAction } from '../../app/actions.ts';
import { applicationHandoff, compareMatches, labels, tasks, type Match } from './journey-model.ts';
import { OpportunitySearchButton } from './live-updates.tsx';
import { nextOnboardingStep } from './onboarding.ts';

type Props = {
  selected: string; requestId: string; interests: string[]; configured: boolean; items: Match[]; progress: JourneyItem[];
  view: 'find' | 'saved' | 'applications'; setup: boolean; fields: string[]; countries: string[]; today: string;
};

export function Journey({ selected, requestId, interests, configured, items, progress, view, setup, fields, countries, today }: Props) {
  const [focus, setFocus] = useState(selected);
  const [query, setQuery] = useState('');
  const [degree, setDegree] = useState(false);
  const [funding, setFunding] = useState(false);
  const [country, setCountry] = useState('');
  const [budget, setBudget] = useState(false);
  const [intake, setIntake] = useState('');
  const [stage, setStage] = useState('');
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
      try {
        if (await updateJourney(...args) === 'expired') location.assign('/recovery/session-expired');
      }
      catch { setError('Could not save your changes. Please try again.'); }
    });
  }
  const records = new Map(optimistic.map(p => [p.id, p]));
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const filtered = Boolean(focus || words.length || country || budget || intake || degree || funding || dated || stage);
  const available = items.filter(item => {
    const entry = records.get(item.id);
    return view === 'saved' ? entry?.saved : view === 'applications' ? entry?.started : !item.rejected;
  });
  const rows = available.filter(item => {
    if (focus && item.id !== focus) return false;
    if (stage && (records.get(item.id)?.plan?.stage ?? 'preparing') !== stage) return false;
    if (budget && !item.withinBudget) return false;
    if (intake && intake !== item.intake) return false;
    if (degree && item.kind !== 'msc_program') return false;
    if (funding && !item.funding && item.kind !== 'scholarship') return false;
    if (country && item.country !== country) return false;
    if (dated && (!item.date || item.date.slice(0,10) < today)) return false;
    const text = [item.name, item.institution, item.field, item.country, labels[item.kind], ...item.interests, item.funding ? 'funding scholarship' : ''].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  }).sort((a,b) => (view === 'find' ? compareMatches(a, b) : 0) ||
    (view === 'applications' ? (records.get(a.id)?.plan?.target || 'z').localeCompare(records.get(b.id)?.plan?.target || 'z') : 0) ||
    (a.date || 'z').localeCompare(b.date || 'z'));
  const completed = rows.find(item => applicationHandoff(item, records.get(item.id), today));
  const planned = view === 'applications' && rows.find(item => !item.rejected && records.get(item.id)?.plan?.target);
  const active = (planned || completed) ?? rows.find(item => !item.rejected && records.get(item.id)?.started)
    ?? rows.find(item => !item.rejected);
  const next = active && records.get(active.id);
  const reminder = next?.started && next.plan && (next.plan.stage !== 'preparing' || next.plan.nextStep || next.plan.target)
    ? planReminder(next.plan, today) : null;
  const handoff = active && !reminder ? applicationHandoff(active, next, today) : null;
  const action = reminder ? reminder.step : next?.started ? tasks.find(([key]) => !next.done.includes(key))?.[1] :
    next?.done.length ? 'Resume your checklist' : 'Start a checklist';
  const caution = active && !next?.started && (active.unverified || active.priority.stale
    ? 'Verify the source with the institution before starting.'
    : active.priority.gaps[0]);
  const needsTargets = !countries.length || !interests.length;
  const onboarding = view === 'find' ? nextOnboardingStep({ profileIncomplete: setup,
    hasTargets: !needsTargets, opportunityCount: items.length, progress: optimistic }) : null;
  const chip = 'min-w-0 max-w-full break-words rounded-full border border-line px-4 py-2 text-sm font-semibold bg-white hover:border-green aria-pressed:bg-green-dark aria-pressed:text-white';
  const clear = () => { setFocus(''); setQuery(''); setDegree(false); setFunding(false); setCountry(''); setIntake(''); setBudget(false); setDated(false); setStage(''); };
  return <main className="mx-auto min-w-0 max-w-6xl">
    <StudyBanner section={view === 'find' ? 'matches' : view}
      title={view === 'find' ? 'Find MSc programs and funding' : view === 'saved' ? 'Saved opportunities' : 'Your applications'}
      detail={view === 'find' ? 'Search with your study goals, then compare the results with your academic profile.' :
        view === 'saved' ? 'Compare your picks and start a checklist for each one you want to pursue.' :
        'Track your preparation here. Submit each application on the official site.'}
      {...(view === 'find' ? {} : { count: available.length })}/>
    <div className="mb-5 grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(255px,1fr)]">
      <section id="find-online" className="min-w-0 scroll-mt-24">
        {view === 'find' && <div className={ui.panel + ' mb-6'}>
          <div className={ui.cardTopline}>
            <h2 className="font-display text-lg font-semibold">New web search</h2>
            <Link href="/profile#profile-2" className="text-sm font-semibold text-green underline">Edit study goals</Link>
          </div>
          {needsTargets ? <div className="my-4">
            <p className="mb-3 text-muted">Add your target countries and research interests to personalize your search.</p>
            <Link href="/profile#profile-2" className={ui.primaryButton}>Set search preferences</Link>
          </div> : <>
            <p className="my-3 break-words text-sm text-muted">Research interests from your profile · <strong className="text-ink">{interests.join(', ')}</strong></p>
            {configured ? <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" action={discoverOpportunitiesAction}>
              <input name="requestId" type="hidden" value={requestId}/>
              <label className={ui.formLabel}>Where do you want to study?
                <select name="country" className={ui.input}>
                  {countries.map(value => <option key={value}>{value}</option>)}
                  {countries.length > 1 && <option value="">First {Math.min(countries.length, 5)} profile countries</option>}
                </select>
              </label>
              <OpportunitySearchButton>Search the web with Gemini</OpportunitySearchButton>
              <p className="text-sm text-muted sm:col-span-2">Each new search uses your daily search budget. Review programs, scholarships and graduate schemes in <Link href="/programs" className="font-semibold text-green underline">Programs and funding</Link>.</p>
            </form> : <p className={ui.note}>Web search is unavailable. <Link href="/programs" className="underline">Browse or import a program</Link>.</p>}
          </>}
          <div className="mt-4 border-t border-line pt-4 text-sm">
            Looking for a supervisor? <Link className="font-semibold text-green underline" href="/discovery">Search for professors →</Link>
          </div>
        </div>}
        {error && <p role="alert" className={ui.warning}>{error}</p>}
        <div className={ui.cardTopline}>
          <h2 id="matches" tabIndex={-1} className="scroll-mt-36 text-xl font-bold">{view === 'find' ? 'Your match feed' : view === 'saved' ? 'Compare opportunities' : 'Your checklists'}</h2>
          <Link href="/programs" className="text-sm font-semibold text-green underline">Review programs →</Link>
        </div>
        {available.length > 0 && <div className="my-4">
          <label className={ui.formLabel}><span className="sr-only">Filter existing opportunities</span>
            <input type="search" placeholder="Subject, institution or country" className={ui.input}
              value={query} onChange={e => setQuery(e.target.value)}/>
          </label>
          <details className="mt-3">
            <summary className="w-fit cursor-pointer rounded-full border border-line bg-white px-4 py-2.5 text-sm font-semibold">Filter opportunities{filtered ? ' · Active' : ''}</summary>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={chip} aria-pressed={degree} onClick={() => setDegree(!degree)}>MSc</button>
              {fields.slice(0,2).map(field => <button key={field} className={chip} aria-pressed={query === field}
                onClick={() => setQuery(query === field ? '' : field)}>{field}</button>)}
              <button className={chip} aria-pressed={funding} onClick={() => setFunding(!funding)}>Funding options</button>
              <select aria-label="Filter by country" className={chip} value={country} onChange={e => setCountry(e.target.value)}>
                <option value="">All countries</option>
                {[...new Set([...countries,...items.map(i => i.country)])].filter(Boolean).map(c => <option key={c}>{c}</option>)}
              </select>
              <select aria-label="Filter by intake" className={chip} value={intake} onChange={e => setIntake(e.target.value)}>
                <option value="">All intakes</option>
                {[...new Set(available.map(i => i.intake))].filter(Boolean).sort().map(term => <option key={term}>{term}</option>)}
              </select>
              <button className={chip} aria-pressed={budget} onClick={() => setBudget(!budget)}>Within tuition budget</button>
              {view === 'applications' && <select className={chip} aria-label="Filter by application status" value={stage} onChange={e => setStage(e.target.value)}>
                <option value="">All statuses</option>
                {Object.entries(applicationStages).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}
              </select>}
              <button className={chip} aria-pressed={dated} onClick={() => setDated(!dated)}>Upcoming deadlines</button>
            </div>
          </details>
          {filtered && <button className="min-h-11 text-sm text-green underline" onClick={clear}>{focus ? 'Show all opportunities' : 'Clear filters'}</button>}
          {budget && <p className="mt-2 text-sm text-muted">Only documented annual fees within your <Link href="/profile" className="underline">profile budget</Link> in the same currency are shown.</p>}
        </div>}
        {view === 'find' && rows.length > 0 && <details className="my-2 text-sm text-muted">
          <summary className="cursor-pointer font-semibold text-green">How matches are ordered</summary>
          <p className="mt-2">Reviewed options with no known gaps come first. Within each group, we compare research interests, field, country and confirmed requirements. Missing evidence stays unknown. Order does not predict admission or funding.</p>
          <Link href="/profile" className="inline-block py-2 text-green underline">Edit matching preferences</Link>
        </details>}
        <p className="mb-5 mt-1 text-sm text-muted" aria-live="polite">{rows.length} {rows.length === 1 ? 'opportunity' : 'opportunities'}{filtered ? ' matching your filters' : ''}</p>
        {!rows.length && <div className={ui.panel}>
          <h3 className={ui.sectionTitle}>{filtered ? 'No matches for these filters' : view === 'find' ? 'Find your first opportunity' : view === 'saved' ? 'Save a match to revisit it here' : 'Start a checklist from a match'}</h3>
          {filtered ? <button className={ui.secondaryButton} onClick={clear}>Clear filters</button> :
            view !== 'find' ? <Link href="/workspace" className={ui.primaryButton}>Find matches</Link> :
            <><p className="mb-4 text-muted">Search university pages for MSc programs or explore scholarship and graduate opportunities.</p>
            <Link className={ui.secondaryButton} href={setup ? '/profile' : '/programs'}>{setup ? 'Add your preferences' : 'Browse programs'}</Link></>}
        </div>}
        <div className={ui.list}>{rows.map(item => {
          const entry = records.get(item.id);
          const ready = applicationHandoff(item, entry, today);
          const source = item.source || item.instructions?.url;
          const institution = item.institution.trim();
          const unknown = !institution || /^(?:unknown|institution not established|institution unknown)$/i.test(institution);
          return <article key={item.id} id={'match-' + item.id} className={ui.panel + ' scroll-mt-36 break-words'}>
            <div className={ui.cardTopline}><span className={ui.privateLabel}>{labels[item.kind]} · {item.country}{item.intake && ' · ' + item.intake}</span>
              {item.unverified ? <span className={ui.status}>Verify deadline</span> : item.date ? <span className={ui.status}>{(item.date.slice(0,10) < today ? 'Passed · ' : item.reviewed ? 'Due · ' : 'Check date · ') + item.date.slice(0,10)}</span>
                : <a className={ui.status + ' underline'} href={source || '/programs'}>Check deadline {source ? '↗' : '→'}</a>}</div>
            <h3 className="mb-1 mt-4 text-xl font-bold leading-tight">{item.name}</h3>
            <p className="text-sm text-muted">{unknown ? 'Confirm the institution' : institution}
              {source && !item.unverified && <> · <a className="text-green underline" href={source}>{new URL(source).hostname} ↗</a></>}
            </p>
            {item.unverified && <div className={ui.warning + ' mt-3'}>
              <strong>Unverified web source</strong>
              <p>Verify the dates and requirements directly with the institution before sharing any information.</p>
              {source && <a className="font-semibold underline" href={source} rel="noreferrer">Check source</a>}
            </div>}
            {!item.unverified && !item.rejected && item.kind !== 'company_graduate_program' &&
              <a href={`/programs#program-${encodeURIComponent(item.id)}`} className="text-sm font-semibold text-green underline">Review requirements and funding →</a>}
            <p className="my-4 rounded-2xl bg-green-soft px-4 py-3 text-sm text-green-dark">{item.rejected ? 'Rejected during review.' : item.reason}</p>
            {!item.rejected && !item.unverified && item.kind !== 'company_graduate_program' &&
              <details className="my-3 space-y-2 rounded-xl border border-line p-4 text-sm" open={Boolean(item.priority.gaps.length || item.priority.stale)}>
                <summary className="cursor-pointer font-semibold">{item.priority.stale ? 'Source needs a fresh check' : item.priority.checked ? 'Your profile comparison' : 'Needs source review'}</summary>
                {!item.priority.checked && <p>Review the official evidence to check your qualifications.</p>}
                {item.priority.gaps.length > 0 && <ul className="list-disc space-y-1 pl-5 text-amber">
                  {item.priority.gaps.map(gap => <li key={gap}>{gap}</li>)}
                </ul>}
                {item.priority.strengths.length > 0 && <p className="text-green-dark">{item.priority.strengths.join(' ')}</p>}
                {item.priority.unknown.length > 0 && <p className="text-muted">Still to confirm · {item.priority.unknown.join(', ')}</p>}
                {item.priority.checked && <p className="text-xs text-muted">Main source checked {item.priority.checked}</p>}
              </details>}
            {!item.unverified && <ApplicationSteps instructions={item.instructions} documents={item.documents} quotedRoute={item.quotedRoute}/>}
            {entry?.started && !item.rejected && (view === 'applications'
              ? <JourneyPlanner id={item.id} plan={entry.plan} today={today}/>
              : <Link className="mb-3 inline-block font-semibold text-green underline" href={'/workspace?view=applications#match-' + encodeURIComponent(item.id)}>
                {applicationStages[entry.plan?.stage ?? 'preparing'][0]} · Manage application →
              </Link>)}
            {entry?.started && <fieldset disabled={pending || item.rejected} className="grid gap-2 rounded-xl bg-paper p-4 text-sm">
              <legend className="px-1 font-semibold text-green-dark">{entry.done.length === tasks.length ? 'Checklist complete' : entry.done.length + ' of ' + tasks.length + ' steps complete'}</legend>
              <progress className="h-2 w-full accent-green" aria-label="Checklist progress" value={entry.done.length} max={tasks.length}/>
              {tasks.map(([key,label]) => <label key={key} className="flex items-start gap-2">
                <input className="mt-1 accent-green" type="checkbox" checked={entry.done.includes(key)}
                  onChange={e => change(item.id,e.target.checked ? 'check' : 'uncheck',key)}/>{label}</label>)}
            </fieldset>}
            {ready && <div className={ui.note + ' mt-3'}>
              <strong>Checklist complete. GradReach hasn’t submitted an application.</strong>
              <p className="my-2">{ready.detail}</p>
              <a href={ready.href} rel="noreferrer" className={ui.primaryButton}>{ready.label}</a>
            </div>}
            <div className={ui.actions}>
              {!item.rejected && !entry?.started && <button disabled={pending} onClick={() => change(item.id,'start')} className={ui.primaryButton}>{entry?.done.length ? 'Resume checklist' : 'Start checklist'}</button>}
              {entry?.started && <button className={ui.secondaryButton} disabled={pending}
                onClick={() => change(item.id, 'pause')}>Pause checklist</button>}
              {(!item.rejected || entry?.saved) && <button disabled={pending} aria-pressed={!!entry?.saved} className={ui.secondaryButton}
                onClick={() => change(item.id,entry?.saved ? 'unsave' : 'save')}>{entry?.saved ? 'Unsave' : 'Save'}</button>}
              {!item.unverified && item.deadlineSource && item.deadlineSource !== item.source && <a className="text-sm text-green underline" href={item.deadlineSource}>Deadline source ↗</a>}
            </div>
          </article>;
        })}</div>
      </section>
      <div className="row-start-1 grid min-w-0 gap-5 lg:sticky lg:top-24 lg:col-start-2">
        {onboarding && <aside className="rounded-3xl bg-[#ffe3c9] p-5 text-[#492e21]" aria-label="Getting started">
          <progress aria-label="Getting started progress" max={7} value={onboarding.completed} className="float-right h-2 w-1/4 accent-green"/>
          <p className="text-xs font-semibold">Getting started · step {onboarding.completed + 1} of 7</p>
          <h2 className="mt-2 font-display text-lg font-semibold">{onboarding.step.label}</h2>
          <p className="my-2 text-sm">{onboarding.step.detail}</p>
          <Link href={onboarding.step.href} className="mt-2 inline-flex min-h-11 items-center rounded-full bg-[#492e21] px-5 text-sm font-semibold text-white hover:underline">{onboarding.step.action}</Link>
        </aside>}
        {(!onboarding || available.length > 0) && <aside className="rounded-3xl bg-[#123f34] p-6 text-white">
          <h2 className="text-sm font-semibold text-emerald-200">Next best step</h2>
          <p className="my-4 break-words text-2xl font-bold leading-tight">{handoff?.title ?? (caution ? 'Check this before starting' : active ? action : filtered ? 'Try a different filter' :
            needsTargets ? 'Add your study goals' : 'Find new matches')}</p>
          {active && <p className="mb-4 break-words text-sm text-emerald-50">{active.name}</p>}
          {reminder?.date && <p className="mb-4 text-sm">{reminder.date}</p>}
          {caution && <p className="mb-4 text-sm">{caution}</p>}
          {handoff && <p className="mb-4 text-sm">{handoff.detail}</p>}
          {filtered && !active ? <button className={ui.secondaryButton} onClick={clear}>Clear filters</button> :
            handoff ? <a className={ui.secondaryButton} href={handoff.href} rel="noreferrer">{handoff.label}</a> :
            active && caution ? <a className={ui.secondaryButton} href={active.unverified ? '#match-' + encodeURIComponent(active.id) : '/programs#program-' + encodeURIComponent(active.id)}>Review evidence</a> :
            active && !next?.started ? <button className={ui.secondaryButton} disabled={pending}
              onClick={() => change(active.id, 'start')}>{action}</button> :
            active ? <a className={ui.secondaryButton} href={'#match-' + encodeURIComponent(active.id)}>{reminder ? 'View application' : 'Open checklist'}</a> :
            needsTargets ? <Link href="/profile#profile-2" className={ui.secondaryButton}>Edit profile</Link> :
            view !== 'find' ? <Link href="/workspace" className={ui.secondaryButton}>Find matches</Link> :
            configured ? <a href="#find-online" className={ui.secondaryButton}>Go to web search</a> :
            <Link href="/programs" className={ui.secondaryButton}>Browse programs</Link>}
        </aside>}
      </div>
    </div>
  </main>;
}
