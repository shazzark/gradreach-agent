'use client';

import Link from 'next/link';
import { useSearchPending } from './live-updates.tsx';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { startManualSearchAction } from '../../app/actions.ts';
import type { JobProgressStage } from '../domain/job-progress.ts';
import { ui } from './ui-classes.ts';
import { manualSearchDisabledReason } from './manual-web-search-view.ts';

const messages: Partial<Record<JobProgressStage, string>> = {
  starting: 'Preparing search', searching: 'Searching with Gemini', fetching_pages: 'Checking research pages',
  saving_candidates: 'Saving matches for review', persisting_checks: 'Saving source checks',
};

export function ManualWebSearch({ countries, fields, researchInterests, providerConfigured, running, stage }: {
  countries: string[]; fields: string[]; researchInterests: string[]; providerConfigured: boolean;
  running: boolean; stage?: JobProgressStage | undefined;
}) {
  const router = useRouter();
  const [selection, setSelection] = useState('');
  const country = countries.includes(selection) ? selection : countries[0] ?? '';
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const active = pending || running;
  const reason = manualSearchDisabledReason({ countries, fields, researchInterests, providerConfigured, country, active });
  useSearchPending(active);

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
      setError('We couldn’t confirm whether the search started. Check your connection and refresh your history before trying again.');
      router.refresh();
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return <section className={ui.panel} aria-labelledby="manual-search-heading">
    <div className={ui.cardTopline}>
      <h2 id="manual-search-heading" className="font-display text-xl font-bold text-ink">Search by country</h2>
      <Link className="text-sm font-semibold text-green underline underline-offset-4" href="/profile#profile-2">Edit profile</Link>
    </div>
    <form onSubmit={event => {
      event.preventDefault();
      void submit(new FormData(event.currentTarget));
    }} className="mt-4">
      <label className={ui.formLabel}>Where would you like to study?
        <select name="region" className={ui.input} value={country} onChange={event => setSelection(event.target.value)}
          disabled={active || !countries.length} required>
          {!countries.length && <option value="">Add a country in your profile</option>}
          {countries.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <button type="submit" className={ui.primaryButton + ' mt-4 w-full rounded-full'} disabled={Boolean(reason)}
        aria-describedby={reason ? 'manual-search-status' : undefined}>
        {active ? 'Searching…' : 'Find professors with Gemini'}
      </button>
      <p className="my-4 text-sm leading-6 text-muted">Gemini searches the web using your country, fields and interests below. Keep personal details out of your preferences. <Link href="/privacy" className="underline">Privacy</Link></p>
      <div id="manual-search-status" role="status" aria-live="polite" className="mt-2 text-sm text-muted">
        {active ? <span className="inline-flex items-center gap-2 text-green">
          <span aria-hidden="true" className="size-2 rounded-full bg-green motion-safe:animate-pulse"/>
          {messages[stage ?? 'starting'] ?? 'Checking results'}
        </span> : reason}
      </div>
      {error && <p className={ui.warning} role="alert">{error} <button type="button" className="underline" onClick={() => router.refresh()}>Refresh history</button></p>}
    </form>
    <dl className="mt-5 grid gap-4 rounded-2xl bg-paper p-4">
      {fields.length > 0 && <div>
        <dt className={ui.eyebrow}>Fields</dt>
        <dd className="mt-1 font-semibold text-ink [overflow-wrap:anywhere]">{fields.join(' · ')}</dd>
      </div>}
      <div>
        <dt className={ui.eyebrow}>Research interests</dt>
        <dd className="mt-2 flex flex-wrap gap-2 text-sm text-muted">
          {researchInterests.length ? researchInterests.map(item =>
            <span key={item} className="max-w-full rounded-xl bg-green-soft px-3 py-1 text-green-dark [overflow-wrap:anywhere]">{item}</span>
          ) : 'No interests added'}
        </dd>
      </div>
    </dl>
  </section>;
}
