import { searchConfigured } from '../../../src/infrastructure/search-provider.ts';
import { ResearchHeading } from '../../../src/web/research-heading.tsx';
import type { Metadata } from 'next';
import Link from 'next/link';
import { searchGuidance } from '../../../src/domain/search-notices.ts';
import { discoveryTimestamp } from '../../../src/web/discovery-run-detail.ts';
import { safeOfficialSourceUrl } from '../../../src/web/safe-source-url.ts';
import { saveDiscoveryScheduleAction, toggleDiscoveryPauseAction } from '../../actions.ts';
import { withOwnerData } from '../../../src/web/owner-data.ts';
import { getAutomaticDiscoverySettings } from '../../../src/web/owner-workflows.ts';
import { MAX_DAILY_SEARCHES } from '../../../src/application/automatic-discovery.ts';
import { ui } from '../../../src/web/ui-classes.ts';
import { ManualWebSearch } from '../../../src/web/manual-web-search.tsx';

export const metadata: Metadata = { title: { absolute: 'GradReach | Research search' } };

export default async function DiscoveryPage({ searchParams }: { searchParams: Promise<{ state?: string; settings?: string }> }) {
  const [{ schedule, configuredCountries, fields, researchInterests, runs, checks }, query] = await Promise.all([
    withOwnerData(getAutomaticDiscoverySettings), searchParams,
  ]);
  const runningRun = runs.find((run) => run.trigger === 'manual' && run.state === 'running' && Date.now() - Date.parse(run.startedAt) < 2 * 60 * 60 * 1000);
  const latest = runs.find((run) => run.trigger === 'manual' && run.state !== 'running');
  const guidance = latest && searchGuidance(latest);
  return <main className="mx-auto min-w-0 max-w-6xl">
    <ResearchHeading title="Find professors"
      description="Look for researchers who share your interests. GradReach checks the source pages and saves potential matches for your review."
      action="Programs and funding" href="/programs"/>
    {query.state === 'unavailable' ? <p className={ui.warning} role="status">We couldn’t update your search settings. Check the schedule and try again.</p>
      : query.state === 'saved' ? <p className={ui.note} role="status">Schedule saved. Automatic searches require an active discovery service.</p> : null}
    <div className="my-6 grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <ManualWebSearch countries={configuredCountries} fields={fields} researchInterests={researchInterests}
        providerConfigured={searchConfigured()} running={Boolean(runningRun)} stage={runningRun?.progressStage}/>
      <aside className="grid min-w-0 gap-4" aria-label="Professor results">
        <section className="min-w-0 rounded-2xl border border-green/15 bg-green-soft p-5 sm:p-7">
          <p className={ui.eyebrow}>Latest search</p>
          {latest ? <>
            <h2 className="mt-2 font-display text-2xl font-bold text-green-dark [overflow-wrap:anywhere]">{latest.country ?? 'Professor search'}</h2>
            <p className="text-sm text-muted"><time dateTime={latest.startedAt}>{discoveryTimestamp(latest.startedAt)}</time> · {latest.state}</p>
            <p className="my-4 text-sm leading-6 text-ink">{latest.counts.results} results scanned · {latest.counts.saved} leads saved · {latest.counts.professorsSaved ?? 0} professor records added</p>
            {guidance ? <p className={ui.warning}>{guidance}</p>
              : latest.state === 'failed' ? <p className={ui.warning}>The search stopped early. Check the search details before trying again.</p>
              : !latest.counts.saved && !latest.counts.professorsSaved ? <p className="text-sm text-ink">No new matches. Check the source history or try another country.</p> : null}
            <Link href={`/discovery/runs/${encodeURIComponent(latest.id)}`} className={ui.secondaryButton + ' mt-4'}>View results →</Link>
          </> : <>
            <h2 className="mt-2 font-display text-2xl font-bold text-green-dark">{runningRun ? 'Checking sources' : 'Ready for your first search?'}</h2>
            <p className="mt-3 text-sm leading-6 text-ink">Your results will appear here. Review each professor’s research and university page before deciding who to contact.</p>
          </>}
        </section>
        <div className={ui.panel}>
          <h2 className={ui.sectionTitle}>Your research list</h2>
          <p className="text-sm leading-6 text-muted">Unverified sources need human review. Searching never sends an email.</p>
          <div className={ui.actions}>
            <Link href="/leads" className={ui.secondaryButton}>Review leads</Link>
            <Link href="/confirmed-professors" className={ui.secondaryButton}>View professors</Link>
          </div>
        </div>
      </aside>
    </div>
    <details className={ui.panel + ' mb-4'}>
      <summary className="cursor-pointer font-semibold">Search history ({runs.length})</summary>
      {runs.length ? runs.map(run => <article key={run.id} className="mt-4 border-t border-line pt-4 text-sm">
        <div className={ui.cardTopline}>
          <Link href={`/discovery/runs/${encodeURIComponent(run.id)}`} className="font-semibold text-green underline [overflow-wrap:anywhere]">
            {run.country ?? run.countries?.join(', ') ?? 'Search'} · {discoveryTimestamp(run.startedAt)}
          </Link>
          <span className={ui.tag}>{run.trigger ?? 'scheduled'} · {run.state}</span>
        </div>
        <p className="mt-2 text-muted">{run.counts.searches} searches · {run.counts.results} scanned · {run.counts.saved} saved · {run.counts.duplicates} duplicates · {run.counts.rejections} rejected · {run.counts.fetchFailures} failed page checks</p>
        {searchGuidance(run) && <p className={ui.warning}>{searchGuidance(run)}</p>}
      </article>) : <p className="mt-3 text-sm text-muted">Your searches will appear here.</p>}
    </details>
    <details className={ui.panel + ' mb-4'}>
      <summary className="cursor-pointer font-semibold">Recent source checks ({checks.length})</summary>
      {checks.length ? checks.map(check => {
        const source = safeOfficialSourceUrl(check.sourceUrl);
        return <article key={check.id} className="mt-4 border-t border-line pt-4 text-sm">
          <strong>{check.outcome === 'checked' ? 'Page checked' : 'Check failed'}</strong> · {discoveryTimestamp(check.checkedAt)}
          {source && <a className="mt-2 block break-all text-green underline" href={source} target="_blank" rel="noreferrer">{source}</a>}
          {check.excerpt && <p className={ui.quote}>{check.excerpt}</p>}
        </article>;
      }) : <p className="mt-3 text-sm text-muted">No pages have been checked yet.</p>}
    </details>
    <details id="scheduled-research" className={ui.panel} open={query.settings === 'schedule' || query.state === 'unavailable'}>
      <summary className="cursor-pointer font-semibold">Scheduled searches <span className={ui.tag}>{schedule.enabled && !schedule.paused ? 'Enabled' : 'Paused or off'}</span></summary>
      <div className="mt-4 border-t border-line pt-4">
        <p className="mb-4 text-sm text-muted">Choose when to repeat your search. Automatic searches require an active discovery service.</p>
        <form action={saveDiscoveryScheduleAction} className={ui.formGrid}>
          <label className={ui.formLabel}>Frequency<select className={ui.input} name="frequency" defaultValue={schedule.frequency}><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>
          <label className={ui.formLabel}>Day (weekly)<select className={ui.input} name="dayOfWeek" defaultValue={schedule.dayOfWeek}>{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, index) => <option value={index} key={day}>{day}</option>)}</select></label>
          <label className={ui.formLabel}>Local time<input className={ui.input} type="time" name="time" defaultValue={schedule.time} required/></label>
          <label className={ui.formLabel}>Timezone<input className={ui.input} name="timeZone" defaultValue={schedule.timeZone || 'Africa/Lagos'} required/><span className="text-xs font-normal text-muted">Use an IANA timezone, for example Africa/Lagos.</span></label>
          <fieldset className={`${ui.fieldset} md:col-span-2`}><legend className="px-1 text-sm font-semibold">Configured countries</legend><div className="grid min-w-0 grid-cols-1 gap-x-5 sm:grid-cols-2 xl:grid-cols-3">{configuredCountries.map((country) => <label key={country} className={ui.checkRow}><input type="checkbox" name="countries" value={country} defaultChecked={schedule.countries.includes(country)}/><span className="break-words">{country}</span></label>)}</div>{configuredCountries.length === 0 ? <p className={ui.muted}>Add a target country to your profile.</p> : null}{schedule.countries.length === 0 ? <p className={ui.muted}>Leave all boxes unchecked to rotate through your profile countries in order.</p> : null}</fieldset>
          <label className="flex items-start gap-2 text-sm md:col-span-2">
            <input type="checkbox" name="researchOpportunities" defaultChecked={schedule.researchOpportunities === true}/>
            <span><strong>Also look for programs and funding</strong><br/>After a successful scheduled professor search, use up to three more Gemini searches for that country. New pages go to Programs for your review.</span>
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold md:col-span-2"><input type="checkbox" name="enabled" defaultChecked={schedule.enabled}/> Enable scheduled discovery</label>
          <div className="flex flex-wrap items-center gap-2 md:col-span-2"><button className={ui.primaryButton} type="submit">Save schedule</button><span className="text-xs text-muted">All searches share a daily limit of {MAX_DAILY_SEARCHES}.</span></div>
        </form>
        <form action={toggleDiscoveryPauseAction} className="mt-4 border-t border-line pt-4"><button className={schedule.paused ? ui.secondaryButton : ui.dangerButton} type="submit">{schedule.paused ? 'Unpause automatic research' : 'Pause automatic research'}</button></form>
      </div>
    </details>
  </main>;
}
