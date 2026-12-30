'use client';

import { searchGuidance } from '../domain/search-notices.ts';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startManualSearchAction } from '../../app/actions.ts';
import type { JobProgressEvent } from '../domain/job-progress.ts';
import type { DiscoveryRun } from '../application/automatic-discovery.ts';
import { ui } from './ui-classes.ts';
import { manualSearchDisabledReason } from './manual-web-search-view.ts';

const messages: Partial<Record<JobProgressEvent['stage'], string>> = {
  starting: 'Preparing search', searching: 'Searching the web', fetching_pages: 'Fetching pages and extracting evidence',
  saving_candidates: 'Saving leads for review', persisting_checks: 'Saving evidence checks',
  completed: 'Search complete', failed: 'Search stopped',
};

export function ManualWebSearch({ countries, verifiedCountries, providerConfigured, runningRun }: {
  countries: string[]; verifiedCountries: string[]; providerConfigured: boolean; runningRun?: DiscoveryRun | undefined;
}) {
  const router = useRouter();
  const [country, setCountry] = useState(countries[0] ?? '');
  const [mode, setMode] = useState('allowlist');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const active = pending || Boolean(runningRun);
  const reason = manualSearchDisabledReason({ countries, verifiedCountries, providerConfigured, country, mode, active });

  useEffect(() => {
    if (!active) return;
    const interval = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(interval);
  }, [active, router]);

  async function submit(form: FormData) {
    if (submitting.current || reason) return;
    submitting.current = true;
    setPending(true);
    setError('');
    try {
      const result = await startManualSearchAction(form);
      if (result.error) setError(result.error);
      router.refresh();
    } catch {
      setError('We couldn’t confirm whether the search started. Check your connection and refresh recent runs before trying again.');
      router.refresh();
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return <section className={`${ui.panel} ${ui.section}`} aria-labelledby="manual-search-heading">
    <h2 id="manual-search-heading" className={ui.sectionTitle}>Manual Web Search</h2>
    <p className="mb-4 text-sm text-muted">Runs a fresh bounded search for the selected country and mode, then saves new leads for review.</p>
    <form action={submit} className="grid gap-4 sm:grid-cols-2">
      <label className={ui.formLabel}>Country
        <select name="region" className={ui.input} value={country} onChange={(event) => setCountry(event.target.value)} disabled={active} required>
          {!countries.length && <option value="">No configured countries</option>}
          {countries.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <label className={ui.formLabel}>Mode
        <select name="mode" className={ui.input} value={mode} onChange={(event) => setMode(event.target.value)} disabled={active}>
          <option value="allowlist">Allowlist</option>
          <option value="open-web">Open web</option>
          <option value="hybrid">Hybrid</option>
        </select>
      </label>
      <div className="sm:col-span-2 grid gap-1 text-sm text-muted">
        <p>Allowlist searches reviewed official university hosts.</p>
        <p>Open web searches the wider web. Unverified hosts require human review.</p>
        <p>Hybrid searches the allowlist first, then the open web within the same budget.</p>
      </div>
      <div className="sm:col-span-2">
        <button type="submit" className={ui.primaryButton} disabled={Boolean(reason)} aria-describedby={reason ? 'manual-search-disabled' : undefined}>Start Web Search Now</button>
        {reason && <p id="manual-search-disabled" className="mt-2 text-sm text-muted">{reason}</p>}
        {error && <p className={ui.warning} role="alert">{error} <button type="button" className="underline" onClick={() => router.refresh()}>Refresh recent runs</button></p>}
      </div>
    </form>
    {active && <div className="mt-6 flex items-center gap-4 rounded-xl border border-green/15 bg-green-soft p-4" role="status" aria-live="polite">
      <span aria-hidden="true" className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-green motion-safe:animate-pulse">
        <span className="h-5 w-5 rounded-full border-2 border-green"/>
      </span>
      <div><strong>Web search in progress</strong><p className="m-0 mt-1 text-sm">{runningRun?.progressStage ? messages[runningRun.progressStage] ?? 'Searching and checking pages' : 'Preparing search'}</p></div>
    </div>}
  </section>;
}

export function SearchSummaryCard({ run, unverifiedCount, reviewCount }: { run: DiscoveryRun; unverifiedCount?: number | undefined; reviewCount?: number | undefined }) {
  const errors = [run.failureCode, ...((run.resultDiagnostics ?? []).filter((item) => item.stage === 'official_page_fetch').map((item) => item.reason))].filter((item): item is string => Boolean(item));
  const providerStatus = run.failureCode?.startsWith('provider_')
    ? run.failureCode : run.state === 'failed' ? 'not identified' : run.searchNotices?.length ? 'see search details below' : 'none recorded';
  return <article className={`${ui.panel} ${ui.section}`} aria-label="Search summary">
    <div className={ui.cardTopline}><h2 className={ui.sectionTitle}>Search summary</h2><span className={ui.status}>{run.state}</span></div>
    <p className="text-sm"><strong>{run.country ?? 'Country unavailable'}</strong> · {run.mode ?? 'allowlist'} · <time dateTime={run.startedAt}>{run.startedAt}</time></p>
    <p className="text-sm text-muted">Search requests {run.counts.searches} · Pages fetched {run.counts.pageFetches ?? 0} · Results scanned {run.counts.results}</p>
    <p className="text-sm text-muted">New leads {run.counts.saved} · Confirmed professors {run.counts.professorsSaved ?? 0} · Human review {reviewCount ?? 'unavailable'} · Unverified hosts {unverifiedCount ?? 'unavailable'} · Duplicates {run.counts.duplicates} · Fetch failures {run.counts.fetchFailures} · Provider errors {providerStatus}</p>
    {searchGuidance(run) && <p role="status" className={ui.warning}>{searchGuidance(run)}</p>}
    {errors.length > 0 && <p className={ui.warning}>Failure codes: {[...new Set(errors)].join(', ')}</p>}
    <Link href={`/discovery/runs/${encodeURIComponent(run.id)}`} className={ui.primaryButton}>View Search Details</Link>
  </article>;
}
