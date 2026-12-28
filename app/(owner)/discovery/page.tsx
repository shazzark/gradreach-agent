import type { Metadata } from 'next';
import { DiscoveryModeSelect } from '../../../src/web/discovery-mode-select.tsx';
import { saveDiscoveryScheduleAction, toggleDiscoveryPauseAction } from '../../actions.ts';
import { runDiscoveryAction, saveDiscoveryScheduleAction, toggleDiscoveryPauseAction } from '../../actions.ts';
import { withOwnerData } from '../../../src/web/owner-data.ts';
import { getAutomaticDiscoverySettings } from '../../../src/web/owner-workflows.ts';
import { DISCOVERY_LIMITS, MAX_DAILY_SEARCHES, discoveryRunFailureLabel } from '../../../src/application/automatic-discovery.ts';
import { ui } from '../../../src/web/ui-classes.ts';
import { ManualWebSearch, SearchSummaryCard } from '../../../src/web/manual-web-search.tsx';

export const metadata: Metadata = { title: { absolute: 'GradReach | Discovery schedule' } };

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
  return <main className="min-w-0">
    <div className={ui.pageHead}><div><h1 className={ui.pageTitle}>Web discovery</h1><p className={ui.pageDescription}>Search for research leads and review what each search found.</p></div><span className={ui.status}>{schedule.enabled && !schedule.paused ? 'Enabled' : 'Disabled / paused'}</span></div>
    {query.state === 'unavailable' ? <p className={ui.warning} role="status">The discovery settings could not be updated. No discovery job was started.</p> : query.state === 'saved' ? <p className={ui.note} role="status">Discovery settings updated. A worker still requires its separate deployment opt-in.</p> : null}
    <ManualWebSearch countries={configuredCountries} verifiedCountries={verifiedCountries} providerConfigured={Boolean(process.env.SEARCH_PROVIDER_API_KEY?.trim())} runningRun={runningRun}/>
    {latestManualRun && <SearchSummaryCard run={latestManualRun} unverifiedCount={unverifiedCount} reviewCount={reviewCount}/>}
    <section className={`${ui.grid} ${ui.section}`} aria-labelledby="scheduled-discovery-heading">
      <article className={`${ui.panel} xl:col-span-2`}>
        <h2 id="scheduled-discovery-heading" className="mb-4 mt-2 font-display text-xl font-bold">Scheduled Discovery</h2><p className="mb-4 text-sm text-muted">Configure automatic research. The worker requires its separate deployment opt-in.</p>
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
      </article>
      <article className={ui.panel}>
        <h2 className={ui.sectionTitle}>Run discovery now</h2>
        <p className={ui.muted}>Up to three results per request. Hybrid searches the allowlist first, then the open web if budget remains. Unverified hosts require human review.</p>
        {verifiedCountries.length ? <form action={runDiscoveryAction} className="mb-5 grid gap-3">
          <label className={ui.formLabel}>Configured country<select className={ui.input} name="region" required>
            {verifiedCountries.map((country) => <option key={country} value={country}>{country}</option>)}
          </select></label>
          <DiscoveryModeSelect/>
          <button className={ui.secondaryButton} type="submit">Prepare evidence</button>
        </form> : null}
        <p className={ui.eyebrow}>Human decisions stay human</p><h2 className="mb-2 mt-2 font-display text-xl font-bold">Evidence only</h2><p className="text-sm leading-6 text-muted">Automatic checks add separate dated inspection records. They never accept or reject a professor, approve outreach, or send email. MongoDB remains authoritative for saved leads.</p></article>
    </section>
    <section className={ui.section}><h2 className={ui.sectionTitle}>Recent runs</h2>{runs.length ? <div className={ui.list}>{runs.map((run) => <article className={ui.panel} key={run.id}><div className={ui.cardTopline}><strong>{run.country ?? 'No country selected'}</strong><span className={ui.status}>{run.state}</span></div><p className="mb-0 mt-2 break-words text-sm text-muted">{run.startedAt} · {run.trigger ?? 'scheduled'} · {run.mode ?? 'allowlist'} · {run.counts.searches} searches, {run.counts.saved} saved, {run.counts.duplicates} duplicates, {run.counts.rejections} rejected, {run.counts.inspected} pages inspected{run.targetingMode ? ` · ${run.targetingMode === 'api_country' ? 'Brave country targeting' : run.mode === 'open-web' ? 'Query targeting' : 'Query and official-host targeting'}` : ''}{run.failureCode ? ` · ${discoveryRunFailureLabel(run.failureCode)}` : ''}</p></article>)}</div> : <p className={ui.panel}>No discovery runs recorded.</p>}</section>
    <section className={ui.section}><h2 className={ui.sectionTitle}>Recent page checks</h2>{checks.length ? <div className={ui.list}>{checks.map((check) => <article className={ui.panel} key={check.id}><div className={ui.cardTopline}><strong>{check.outcome === 'checked' ? 'Page checked' : 'Check failed'}</strong><span className={ui.status}>{check.checkedAt}</span></div><a className="mt-2 block break-all text-sm text-green underline" href={check.sourceUrl} target="_blank" rel="noreferrer">{check.sourceUrl}</a>{check.excerpt ? <p className="mb-0 mt-3 break-words text-sm text-muted">{check.excerpt}</p> : null}{check.failureCode ? <p className="mb-0 mt-2 text-sm text-muted">Safe status: {check.failureCode}</p> : null}</article>)}</div> : <p className={ui.panel}>No official page checks recorded.</p>}</section>
  </main>;
}
