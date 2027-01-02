import { ExtractionPanel } from '../../../src/web/extraction-panel.tsx';
import { needsRecheck } from '../../../src/domain/evidence-freshness.ts';
import { applicationGuidance } from '../../../src/web/application-guidance.ts';
import { ApplicationSteps } from '../../../src/web/application-steps.tsx';
import { OpportunitySearchButton } from '../../../src/web/live-updates.tsx';
import { searchConfigured } from '../../../src/infrastructure/search-provider.ts';
import { opportunityElapsed, opportunityRunSummary } from '../../../src/web/opportunity-run-summary.ts';
import { StudyBanner } from '../../../src/web/study-banner.tsx';
import type { Metadata } from 'next';
import { randomUUID } from 'node:crypto';
import { discoverOpportunitiesAction, importProgramAction, reassessProgramAction, reviewOpportunityAction } from '../../actions.ts';
import { getOwnerWorkspace, withOwnerData } from '../../../src/web/owner-data.ts';
import { linkedMscProgramEvidence } from '../../../src/application/program-page-evidence.ts';
import { LinkedMscPages } from '../../../src/web/linked-msc-pages.tsx';
import { assessOpportunityFit, assessProgram, scholarshipChecks } from '../../../src/domain/program-assessment.ts';
import { previewSavedExcerpt } from '../../../src/web/lead-card-view.ts';
import { safeOfficialSourceUrl } from '../../../src/web/safe-source-url.ts';
import { ui } from '../../../src/web/ui-classes.ts';

export const metadata: Metadata = { title: { absolute: 'GradReach | Programs' } };

const status = { eligible: 'Met', ineligible: 'Not met', unclear: 'Unknown' };
const facts = ['admissions', 'english', 'tuition', 'funding', 'intake', 'deadline'] as const;

export default async function ProgramsPage({ searchParams }: { searchParams: Promise<{ country?: string; outcome?: string; q?: string; state?: string; run?: string }> }) {
  const [{ programs, profile, candidates }, opportunityRuns, query] = await Promise.all([
    getOwnerWorkspace(), withOwnerData((repositories) => repositories.opportunityDiscoveryRuns.list(10)), searchParams,
  ]);
  const selectedRun = query.state === 'discovered' ? opportunityRuns.find(run => run.id === query.run) : undefined;
  const configured = profile.applicant.target.countries;
  const providerReady = searchConfigured();
  const linkedMscPages = linkedMscProgramEvidence(candidates);
  // Saved assessments are historical. Current eligibility depends on the latest profile and time.
  const now = new Date();
  const latest = new Map(programs.filter(program => !needsRecheck(program, now) && program.reviewStatus === 'approved' &&
    (program.type ?? program.kind ?? 'msc_program') === 'msc_program')
    .map(program => [program.id, assessProgram({ program, profile })]));
  const countries = [...new Set(programs.map((program) => program.country).filter(Boolean))].sort();
  const outcomes = [...new Set([...latest.values()].map((assessment) => assessment.overall))].sort();
  const search = typeof query.q === 'string' ? query.q.trim().toLocaleLowerCase('en') : '';
  const visiblePrograms = programs.filter((program) => {
    const outcome = latest.get(program.id)?.overall ?? 'not assessed';
    return (!query.country || program.country === query.country) && (!query.outcome || outcome === query.outcome) &&
      (!search || `${program.name} ${program.institution}`.toLocaleLowerCase('en').includes(search));
  });
  return <main className="mx-auto min-w-0 max-w-6xl">
    <StudyBanner section="programs" title="Programs and funding"
      detail="Compare MSc options, scholarships and graduate schemes. Check the official terms before applying."/>
    {query.state === 'unavailable' ? <p className={ui.warning} role="status">We could not update your opportunities. Check the source details and try again.</p> : query.state === 'saved' ? <p className={ui.note} role="status">Program record saved.</p> : null}
    {query.state === 'duplicate' ? <p className={ui.note} role="status">An opportunity with this official source is already saved; no duplicate record was created.</p> : null}
    {query.state === 'discovered' ? <p className={ui.note} role="status">{selectedRun ? opportunityRunSummary(selectedRun) : 'Check your recent search history below.'}</p> : null}

    {selectedRun?.savedOpportunityIds?.length ? <section className={ui.section}>
      <h2 className={ui.sectionTitle}>New in this search</h2>
      <ul className="space-y-2">{programs.filter(program => selectedRun.savedOpportunityIds?.includes(program.id)).map(program =>
        <li key={program.id}><a className="font-semibold text-green underline" href={'#program-' + program.id}>{program.name} →</a></li>)}</ul>
      <a href="/workspace#matches" className={ui.primaryButton + ' mt-4'}>Compare matches and start a checklist</a>
    </section> : null}
    <section className={ui.panel + ' mb-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'} aria-label="Manual opportunity discovery">
      <div className="grid min-w-0 gap-2">
        <div className={ui.cardTopline}><div><p className={ui.eyebrow}>Gemini web search</p><h2 className={`${ui.sectionTitle} mb-0 mt-1`}>Discover programs, scholarships and careers</h2></div></div>
        <p className="mt-3 text-sm text-muted">Gemini searches for pages matching your profile. Open each source to confirm eligibility, deadlines and how to apply.</p>
        <a className="text-sm font-semibold text-green underline" href="/workspace?view=applications">View applications →</a>
        {!profile.applicant.target.researchInterests.length ? <p className={ui.warning}><a className="font-semibold underline" href="/profile#profile-2">Add a research interest</a> to start searching.</p> : null}
        {!configured.length && <p className={ui.warning}><a href="/profile" className="underline">Set a target country</a> to search.</p>}
        {!providerReady && <p className={ui.warning}>Gemini search is not configured. You can still import records below.</p>}
      </div>
      <form action={discoverOpportunitiesAction} className={ui.stack + ' rounded-2xl bg-paper p-4'}>
        <input type="hidden" name="requestId" value={randomUUID()}/>
        <label className={ui.formLabel}>Search location
          <select name="country" className={ui.input}>
            {configured.map((country) => <option key={country}>{country}</option>)}
            {configured.length > 1 && <option value="">First {Math.min(configured.length, 5)} saved countries</option>}
          </select>
        </label>
        <OpportunitySearchButton disabled={!providerReady || !configured.length || !profile.applicant.target.researchInterests.length}>Search the web with Gemini</OpportunitySearchButton>
      </form>
      {!selectedRun && opportunityRuns[0]?.stopReasons.includes('budget_exhausted') && <p className={ui.warning} role="status">The last run reached your daily search budget. Try again on the next discovery day.</p>}
    </section>

    <div className="mb-4 rounded-3xl border border-line bg-white px-5 [&_details]:my-4">
      <ExtractionPanel state={query.state}/>
    </div>
    <details className={ui.panel} open={query.state === 'discovered'}>
      <summary className={ui.sectionTitle + ' cursor-pointer'}>Opportunity discovery history ({opportunityRuns.length})</summary>
      {opportunityRuns.length ? <div className={ui.list}>{opportunityRuns.map((run) => <article className={ui.panel} key={run.id}><div className={ui.cardTopline}><div><p className={ui.eyebrow}>{run.trigger === 'scheduled' ? 'Scheduled research · ' : ''}{run.countries.join(', ') || 'No countries selected'}</p><p className="mb-0 mt-1 text-xs text-muted">{run.startedAt}{run.completedAt ? ` · finished ${run.completedAt}` : ''}{opportunityElapsed(run)}</p></div><span className={ui.status}>{run.state}</span></div><p className="mt-2 text-sm">{opportunityRunSummary(run)}</p><p className="mt-3 text-sm text-muted">{run.counts.searches} searches · {run.counts.results} results · {run.counts.pagesFetched} pages fetched · {run.counts.interestMatches} interest matches · {run.counts.saved} saved · {run.counts.duplicates} duplicates · {run.counts.rejected} rejected · {run.counts.failures} failures</p><ul className="m-0 list-none space-y-1 p-0 text-xs text-muted">{run.sources.map((source) => <li key={`${source.country}-${source.source}-${source.hosts.join(',')}`}>{source.country} · {source.source} · {source.hosts.join(', ') || 'Gemini web search'} · {source.counts.saved} saved, {source.counts.duplicates} duplicates{source.stopReasons.length ? ` · ${source.stopReasons.join(', ')}` : ''}</li>)}</ul></article>)}</div> : <p className={ui.panel}>No searches yet. Start one above to review the results here.</p>}
    </details>

    <section className={`${ui.panel} ${ui.section}`}>
      <div className="mb-4"><p className={ui.eyebrow}>Browse records</p><h2 className={`${ui.sectionTitle} mb-0 mt-1`}>Find a program</h2></div>
      <form method="get" action="/programs" className="grid min-w-0 grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className={ui.formLabel}>Institution or program<input className={ui.input} name="q" defaultValue={query.q ?? ''} maxLength={200}/></label>
        <label className={ui.formLabel}>Country<select className={ui.input} name="country" defaultValue={query.country ?? ''}><option value="">All countries</option>{countries.map((country) => <option key={country}>{country}</option>)}</select></label>
        <label className={ui.formLabel}>Assessment outcome<select className={ui.input} name="outcome" defaultValue={query.outcome ?? ''}><option value="">All outcomes</option>{outcomes.map((outcome) => <option key={outcome}>{outcome}</option>)}<option value="not assessed">Not assessed</option></select></label>
        <button className={ui.primaryButton} type="submit">Apply filters</button>
      </form>
    </section>

    <details className={ui.panel}>
      <summary className="cursor-pointer font-semibold">MSc pages linked from professor discovery ({linkedMscPages.length})</summary>
      <p className="text-sm text-muted">These source excerpts were saved during discovery. Review them before relying on a program or application detail.</p>
      <LinkedMscPages pages={linkedMscPages}/>
    </details>

    <section className={ui.section}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><h2 className={ui.sectionTitle}>Your opportunity library</h2><span className={ui.eyebrow}>{visiblePrograms.length} matching records</span></div>
      {visiblePrograms.length ? <div className={ui.list}>{visiblePrograms.map((program) => {
        const type = program.type ?? 'msc_program';
        const result = program.reviewStatus === 'approved' ? latest.get(program.id) : undefined;
        const stale = needsRecheck(program, now);
        const award = !stale && scholarshipChecks(program, profile, now);
        const fit = assessOpportunityFit(program, profile);
        return <article id={'program-' + program.id} className={`${ui.panel} min-w-0 scroll-mt-36 [overflow-wrap:anywhere]`} key={program.id}>
          <div className={ui.cardTopline}><div className="min-w-0"><p className={ui.eyebrow}>{program.institution}</p><h3 className="mb-0 mt-1 break-words font-display text-lg font-bold">{program.name}</h3></div><span className={ui.status}>{program.reviewStatus ?? 'pending review'}</span></div>
          <p className="mb-0 mt-3 break-words text-sm text-muted">{program.country} <span aria-hidden="true">·</span> Intake {program.intake}</p>
          <p className="mb-0 mt-2 text-xs font-semibold uppercase tracking-wide text-muted">{type.replaceAll('_', ' ')} · {program.field || 'Field unknown'} · {program.degree || 'Degree not stated'}</p>
          {stale && <p className={ui.warning}>Recheck this source before relying on its requirements. Comparisons are paused until the evidence is current.</p>}
          {program.sourceEvidence ? <p className="mt-2 text-xs text-muted">Source checked {program.lastCheckedAt?.slice(0, 10) ?? program.sourceEvidence.checkedAt.slice(0, 10)} · <a className="break-all font-semibold text-green underline" href={safeOfficialSourceUrl(program.sourceEvidence.sourceUrl) ?? undefined} target="_blank" rel="noopener noreferrer">open source</a></p> : <p className="mt-2 text-xs text-muted">A primary official source has not been recorded.</p>}
          {program.sourceEvidence && <details><summary className="cursor-pointer text-sm font-semibold">Review source excerpt</summary><p className="break-words text-sm">{program.sourceEvidence.excerpt}</p></details>}
          {!program.sourceEvidence?.uncertainty && <ApplicationSteps {...applicationGuidance(program)}/>}
          {program.reviewStatus !== 'rejected' && <a className="text-sm font-semibold text-green underline" href={`/workspace?match=${encodeURIComponent(program.id)}#match-${encodeURIComponent(program.id)}`}>Save or start checklist</a>}
          {program.eligibility ? <p className="text-sm">Eligibility source says: {program.eligibility.summary} (<a className="text-green underline" href={safeOfficialSourceUrl(program.eligibility.evidence.sourceUrl) ?? undefined}>source</a>)</p> : <p className="text-sm text-muted">Eligibility requirements: unknown.</p>}
          {program.fundingDetails ? <p className="text-sm">Funding: {program.fundingDetails.summary} (<a className="text-green underline" href={safeOfficialSourceUrl(program.fundingDetails.evidence.sourceUrl) ?? undefined}>source</a>)</p> : null}
          {program.compensation ? <p className="text-sm">Compensation: {program.compensation.summary} (<a className="text-green underline" href={safeOfficialSourceUrl(program.compensation.evidence.sourceUrl) ?? undefined}>source</a>)</p> : null}
          {program.deadline ? <p className="text-sm">Deadline stated by source: {program.deadline.date.slice(0, 10)} (<a className="text-green underline" href={safeOfficialSourceUrl(program.deadline.evidence.sourceUrl) ?? undefined}>source</a>)</p> : null}
          <p className="mb-0 mt-2 text-sm"><strong>Evidence fit:</strong> {fit.outcome.replaceAll('_', ' ')}. {fit.reasons.join(' ')}</p>
          {award && <section className="my-4 rounded-xl bg-paper p-4 text-sm">
            <h4 className="font-bold">Scholarship requirements</h4>
            <p>These checks cover the recorded criteria. Confirm all terms with the provider before applying.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {Object.entries(award).map(([label, check]) => <div key={label} className="rounded-lg bg-white p-3">
                <strong>{label} · {status[check.outcome]}</strong>
                <p className="text-muted">{check.reasons.join(' ')}</p>
                {check.evidence.map((source, index) => <div key={index}>
                  <blockquote className="my-2 break-words">{source.excerpt}</blockquote>
                  <a className="text-green underline" href={safeOfficialSourceUrl(source.sourceUrl)} target="_blank" rel="noopener noreferrer">Source checked {source.checkedAt.slice(0, 10)} ↗</a>
                </div>)}
              </div>)}
            </div>
            <a className="mt-3 inline-block text-green underline" href="/profile">Update your profile</a>
          </section>}
          {result && <p className="mt-3 text-sm"><strong>Recorded criteria · {status[result.overall]}</strong> · Includes funding preferences and budget. This is not an admission decision.</p>}
          {result ? <details className="mt-4 rounded-xl border border-line bg-paper px-4"><summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold">Assessment reasons and source evidence</summary><div className="grid min-w-0 grid-cols-1 gap-3 pb-4 sm:grid-cols-2 xl:grid-cols-3">{facts.map((field) => <section className="min-w-0 rounded-xl border border-line bg-white p-3.5" key={field}><h4 className="mb-2 mt-0 break-words font-display text-sm font-bold capitalize">{field} <span className="font-mono text-xs font-medium text-muted">· {status[result[field].outcome]}</span></h4><ul className="my-2 list-disc space-y-1 pl-5 text-sm text-muted">{result[field].reasons.map((reason, index) => <li className="break-words" key={index}>{reason}</li>)}</ul>{result[field].evidence.map((item, index) => { const href = safeOfficialSourceUrl(item.sourceUrl); return <div className="mt-3 border-t border-line pt-3 text-sm" key={index}>{href ? <a className="break-all font-semibold text-green underline underline-offset-4" href={href} target="_blank" rel="noopener noreferrer">{href}</a> : <span className="text-muted">Official source unavailable</span>}<p className="mb-1 mt-2 break-words text-muted">Checked {item.checkedAt.slice(0, 10)}</p><p className="mb-0 break-words">{previewSavedExcerpt(item.excerpt)}</p>{item.excerpt.length > 260 ? <details className="mt-2"><summary className="min-h-11 cursor-pointer py-2 text-xs font-semibold">Show full saved excerpt</summary><p className="break-words">{item.excerpt}</p></details> : null}</div>; })}</section>)}</div></details> : program.reviewStatus === 'pending' && type !== 'company_graduate_program' ? <p className="my-3 text-sm text-muted">Review the source before comparing requirements.</p> : null}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">{program.sourceEvidence?.uncertainty ? <p className={ui.warning}>{program.sourceEvidence.uncertainty}</p> : program.reviewStatus !== 'approved' ? <form action={reviewOpportunityAction}><input type="hidden" name="programId" value={program.id}/><input type="hidden" name="decision" value="approved"/><button className={ui.secondaryButton} type="submit" disabled={!program.sourceEvidence || Boolean(program.sourceEvidence.uncertainty.trim())}>Review and approve</button></form> : null}{program.reviewStatus !== 'rejected' ? <form action={reviewOpportunityAction}><input type="hidden" name="programId" value={program.id}/><input type="hidden" name="decision" value="rejected"/><button className={ui.secondaryButton} type="submit">Reject</button></form> : null}{type === 'msc_program' && program.reviewStatus === 'approved' ? <form action={reassessProgramAction}><input type="hidden" name="programId" value={program.id}/><button className={ui.secondaryButton} type="submit">Reassess against current profile</button></form> : null}</div>
        </article>;
      })}</div> : <p className={`${ui.panel} ${ui.muted}`}>{programs.length ? 'No saved programs match these filters.' : 'Search above or add an opportunity below to begin comparing options.'}</p>}
    </section>

    <details className={`${ui.panel} ${ui.section}`}><summary className="min-h-11 cursor-pointer py-1 font-display text-lg font-bold">Add an opportunity</summary><p className="mb-4 mt-3 text-sm text-muted">Use type msc_program, scholarship, or company_graduate_program. Include a reviewed official sourceEvidence for each record. Every stated fact needs its own reviewed HTTPS evidence. Missing facts stay unknown. Imports remain pending your review; eligibility is assessed only after approval.</p><form action={importProgramAction} className={ui.stack}><label className={ui.formLabel}>Opportunity record JSON<textarea className={ui.textarea} name="programJson" maxLength={100000} required placeholder={'{"id":"...","type":"company_graduate_program","institution":"...","name":"...","country":"...","intake":"","sourceEvidence":{"sourceUrl":"https://...","checkedAt":"2026-11-11T00:00:00.000Z","excerpt":"...","uncertainty":"","verification":"reviewed"}}'}/></label><button className={`${ui.primaryButton} justify-self-start`} type="submit">Validate and save for review</button></form></details>
  </main>;
}
