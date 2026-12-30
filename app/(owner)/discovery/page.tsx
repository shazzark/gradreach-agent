import { searchGuidance } from '../../../src/domain/search-notices.ts';
import { searchConfigured } from '../../../src/infrastructure/search-provider.ts';
import { ResearchHeading } from '../../../src/web/research-heading.tsx';
import type { Metadata } from 'next';
import { DiscoveryModeSelect } from '../../../src/web/discovery-mode-select.tsx';
import { saveDiscoveryScheduleAction, toggleDiscoveryPauseAction } from '../../actions.ts';
import { withOwnerData } from '../../../src/web/owner-data.ts';
import { getAutomaticDiscoverySettings } from '../../../src/web/owner-workflows.ts';
import { DISCOVERY_LIMITS, MAX_DAILY_SEARCHES, discoveryRunFailureLabel } from '../../../src/application/automatic-discovery.ts';
import { ui } from '../../../src/web/ui-classes.ts';
import { ManualWebSearch, SearchSummaryCard } from '../../../src/web/manual-web-search.tsx';

export const metadata: Metadata = { title: { absolute: 'GradReach | Research search' } };

export default async function DiscoveryPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const [{ schedule, configuredCountries, verifiedCountries, runs, checks }, query] = await Promise.all([
    withOwnerData(getAutomaticDiscoverySettings), searchParams,
  ]);
  const runningRun = runs.find((run) => run.trigger === 'manual' && run.state === 'running' && Date.now() - Date.parse(run.startedAt) < 2 * 60 * 60 * 1000);
  const latestManualRun = runs.find((run) => run.trigger === 'manual' && run.state !== 'running');
  const savedLeads = latestManualRun?.savedLeadIds
    ? await withOwnerData(async (repositories) => Promise.all(latestManualRun.savedLeadIds!.map((id) => repositories.candidates.get(id))))
    : undefined;
  const unverifiedCount = savedLeads?.filter((lead) => lead?.evidenceStatus === 'unverified-host').length;
  const reviewCount = savedLeads?.filter((lead) => lead && !lead.discoveryReview).length;
  return <main className="mx-auto min-w-0 max-w-6xl">
    <ResearchHeading title="Find research opportunities"
      description="Choose a country to look for professors and MSc pages. Check each source before deciding who to contact."
      action="Review leads" href="/leads"/>
    {query.state === 'unavailable' ? <p className={ui.warning} role="status">The discovery settings could not be updated. No discovery job was started.</p> : query.state === 'saved' ? <p className={ui.note} role="status">Schedule saved. Automatic searches require an active discovery service.</p> : null}
    <ManualWebSearch countries={configuredCountries} verifiedCountries={verifiedCountries} providerConfigured={searchConfigured()} runningRun={runningRun}/>
    {latestManualRun && <SearchSummaryCard run={latestManualRun} unverifiedCount={unverifiedCount} reviewCount={reviewCount}/>}
    <details className={`${ui.panel} ${ui.section}`} open={query.state === 'unavailable'}>
      <summary className="cursor-pointer text-lg font-bold">Scheduled Discovery <span className={ui.tag}>{schedule.enabled && !schedule.paused ? 'Enabled' : 'Paused or off'}</span></summary>
      <div className="mt-4 border-t border-line pt-4">
        <p className="mb-4 text-sm text-muted">Choose when to repeat your search. Automatic searches require an active discovery service.</p>
        <form action={saveDiscoveryScheduleAction} className={ui.formGrid}>
          <DiscoveryModeSelect mode={schedule.mode}/>
          <label className={ui.formLabel}>Frequency<select className={ui.input} name="frequency" defaultValue={schedule.frequency}><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>
          <label className={ui.formLabel}>Day (weekly)<select className={ui.input} name="dayOfWeek" defaultValue={schedule.dayOfWeek}>{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, index) => <option value={index} key={day}>{day}</option>)}</select></label>
          <label className={ui.formLabel}>Local time<input className={ui.input} type="time" name="time" defaultValue={schedule.time} required/></label>
          <label className={ui.formLabel}>Timezone<input className={ui.input} name="timeZone" defaultValue={schedule.timeZone || 'Africa/Lagos'} required/><span className="text-xs font-normal text-muted">Use an IANA timezone, for example Africa/Lagos.</span></label>
          <fieldset className={`${ui.fieldset} md:col-span-2`}><legend className="px-1 text-sm font-semibold">Configured countries</legend><div className="grid min-w-0 grid-cols-1 gap-x-5 sm:grid-cols-2 xl:grid-cols-3">{configuredCountries.map((country) => <label key={country} className={ui.checkRow}><input type="checkbox" name="countries" value={country} defaultChecked={schedule.countries.includes(country)}/><span className="break-words">{country}{verifiedCountries.includes(country) ? '' : ' (open web or hybrid)'}</span></label>)}</div>{configuredCountries.length === 0 ? <p className={ui.muted}>Add a target country to your profile.</p> : null}{schedule.countries.length === 0 ? <p className={ui.muted}>An empty selection uses all eligible profile countries in saved order. Allowlist mode requires a reviewed host.</p> : null}</fieldset>
          <label className="flex items-center gap-2 text-sm font-semibold md:col-span-2"><input type="checkbox" name="enabled" defaultChecked={schedule.enabled}/> Enable scheduled discovery</label>
          <div className="flex flex-wrap items-center gap-2 md:col-span-2"><button className={ui.primaryButton} type="submit">Save schedule</button><span className="text-xs text-muted">Each due run: at most {DISCOVERY_LIMITS.searchesPerRun} searches × {DISCOVERY_LIMITS.resultsPerSearch} results and {DISCOVERY_LIMITS.inspectionsPerRun} read-only inspections, capped at {MAX_DAILY_SEARCHES} searches per local day.</span></div>
        </form>
        <form action={toggleDiscoveryPauseAction} className="mt-4 border-t border-line pt-4"><button className={schedule.paused ? ui.secondaryButton : ui.dangerButton} type="submit">{schedule.paused ? 'Unpause automatic research' : 'Pause automatic research'}</button></form>
      </div>
    </details>
    <section className={ui.section}><h2 className={ui.sectionTitle}>Recent runs</h2>{runs.length ? <div className={ui.list}>{runs.map((run) => <article className={ui.panel} key={run.id}><div className={ui.cardTopline}><strong>{run.country ?? 'No country selected'}</strong><span className={ui.status}>{run.state}</span></div><p className="mb-0 mt-2 break-words text-sm text-muted">{run.startedAt} · {run.trigger ?? 'scheduled'} · {run.mode ?? 'allowlist'} · {run.counts.searches} searches, {run.counts.saved} saved, {run.counts.duplicates} duplicates, {run.counts.rejections} rejected, {run.counts.inspected} pages inspected{run.targetingMode ? ` · ${run.targetingMode === 'api_country' ? 'Provider country targeting' : run.mode === 'open-web' ? 'Query targeting' : 'Query and official-host targeting'}` : ''}{run.failureCode ? ` · ${discoveryRunFailureLabel(run.failureCode)}` : ''}</p>{searchGuidance(run) && <p className={ui.warning}>{searchGuidance(run)}</p>}<a className="mt-3 inline-block text-sm font-semibold text-green underline" href={`/discovery/runs/${encodeURIComponent(run.id)}`}>View search details →</a></article>)}</div> : <p className={ui.panel}>Your searches will appear here after your first run.</p>}</section>
    <details className={ui.section}><summary className={ui.sectionTitle + " cursor-pointer"}>Recent page checks</summary>{checks.length ? <div className={ui.list}>{checks.map((check) => <article className={ui.panel} key={check.id}><div className={ui.cardTopline}><strong>{check.outcome === 'checked' ? 'Page checked' : 'Check failed'}</strong><span className={ui.status}>{check.checkedAt}</span></div><a className="mt-2 block break-all text-sm text-green underline" href={check.sourceUrl} target="_blank" rel="noreferrer">{check.sourceUrl}</a>{check.excerpt ? <p className="mb-0 mt-3 break-words text-sm text-muted">{check.excerpt}</p> : null}{check.failureCode ? <p className="mb-0 mt-2 text-sm text-muted">Safe status: {check.failureCode}</p> : null}</article>)}</div> : <p className={ui.panel}>No official pages have been checked yet.</p>}</details>
  </main>;
}
