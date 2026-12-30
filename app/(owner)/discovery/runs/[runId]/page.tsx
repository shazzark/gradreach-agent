import { searchGuidance } from '../../../../../src/domain/search-notices.ts';
import { ResearchHeading } from '../../../../../src/web/research-heading.tsx';
import Link from 'next/link';
import { linkedMscProgramEvidence } from '../../../../../src/application/program-page-evidence.ts';
import { LinkedMscPages } from '../../../../../src/web/linked-msc-pages.tsx';
import { notFound } from 'next/navigation';
import { acceptLeadAction, rejectLeadAction } from '../../../../actions.ts';
import { candidatesFromRun, discoveryTimestamp, runLeadStatus, runRecordIds } from '../../../../../src/web/discovery-run-detail.ts';
import { NewDiscoveryBadge } from '../../../../../src/web/new-discovery-badge.tsx';
import { savedIdsForRun } from '../../../../../src/web/discovery-freshness.ts';
import { withOwnerData } from '../../../../../src/web/owner-data.ts';
import { safeOfficialSourceUrl } from '../../../../../src/web/safe-source-url.ts';
import { ui } from '../../../../../src/web/ui-classes.ts';

export default async function DiscoveryRunPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  if (runId.length > 512 || /[\u0000-\u001f]/.test(runId)) notFound();
  const data = await withOwnerData(async (repositories) => {
    const run = await repositories.discoveryRuns.get(runId);
    if (!run) return undefined;
    const [candidates, professors, children] = await Promise.all([
      repositories.candidates.list(),
      repositories.confirmedProfessors.list(),
      Promise.all((run.countryOutcomes ?? []).map((outcome) => repositories.discoveryRuns.get(outcome.runId))),
    ]);
    return { run, candidates, professors, runs: [run, ...children.filter((child) => child !== undefined)] };
  });
  if (!data) notFound();
  const { run, runs } = data;
  const leads = [...new Map(runs.flatMap((item) => candidatesFromRun(item, data.candidates)).map((lead) => [lead.id, lead])).values()];
  const professorIds = new Set(runs.flatMap((item) => runRecordIds(item, 'confirmed_professor')));
  const professors = data.professors.filter((professor) => professorIds.has(professor.stableId));
  const diagnostics = runs.flatMap((item) => (item.resultDiagnostics ?? []).map((diagnostic) => ({ country: item.country, ...diagnostic })));
  return <main className="mx-auto min-w-0 max-w-6xl">
    <ResearchHeading title={run.country ?? run.countries?.join(', ') ?? 'Search details'} description={<>{run.mode ?? 'allowlist'} · {run.state} · Started {discoveryTimestamp(run.startedAt) ?? 'unknown'}{run.completedAt ? ` · Finished ${discoveryTimestamp(run.completedAt) ?? 'unknown'}` : ''}</>} href="/discovery" action="Back to search"/>
    <div className={ui.actions}><Link className={ui.secondaryButton} href={`/leads?run=${encodeURIComponent(run.id)}`}>View leads from this run</Link></div>
    {searchGuidance(run) && <p className={ui.warning}>{searchGuidance(run)}</p>}<details open={Boolean(run.failureCode)} className={ui.section}><summary className="cursor-pointer font-semibold">What this search did</summary>
      <div className={ui.panel}><p>{run.counts.searches} search requests · {run.counts.pageFetches ?? 0} pages fetched · {run.counts.results} results scanned</p>
        <p>{run.counts.duplicates} duplicates · {run.counts.rejections} rejected · {run.counts.fetchFailures} fetch failures</p>
        {run.failureCode ? <p className={ui.warning}>Provider or run error: {run.failureCode}</p> : null}
        {diagnostics.length ? <ul>{diagnostics.map((item, index) => <li key={index}>Result {item.resultNumber}{item.country ? ` · ${item.country}` : ''} · {item.stage.replaceAll('_', ' ')} · {item.reason.replaceAll('_', ' ')}{item.statusCode ? ` · HTTP ${item.statusCode}` : ''}</li>)}</ul> : <p className={ui.muted}>No per-result diagnostics were recorded for this run.</p>}
      </div>
    </details>
    <section className={ui.section}><h2 className={ui.sectionTitle}>What it found and how useful it is</h2>
      <p className="text-sm text-muted">{run.counts.saved} leads saved · {run.counts.professorsSaved ?? 0} confirmed professor records · {leads.filter((lead) => lead.evidenceStatus === 'unverified-host').length} linked unverified hosts</p>
      <div className={ui.list}>
        {leads.map((lead) => {
          const source = safeOfficialSourceUrl(lead.officialProfileUrl ?? lead.discoveryEvidence?.[0]?.sourceUrl);
          const timestamp = discoveryTimestamp(lead.sourceCheckedAt);
          const foundRun = runs.find((item) => savedIdsForRun(item, 'lead').includes(lead.id));
          const foundAt = foundRun?.state === 'completed' ? foundRun.completedAt ?? foundRun.startedAt : undefined;
          return <article className={ui.panel} key={lead.id}>
            <div className={ui.cardTopline}><h3>{lead.professorName ?? lead.name}</h3><span className={ui.status}>{runLeadStatus(lead)}</span></div>
            <NewDiscoveryBadge timestamp={foundAt}/>
            <p>{lead.institution || 'Institution not verified'} · Source checked {timestamp ?? 'date unavailable'}</p>
            {source ? <a href={source} target="_blank" rel="noreferrer" className="break-all text-green underline">{source}</a> : null}
            {(lead.discoveryEvidence ?? []).filter((evidence) => evidence.kind === 'program').map((evidence) => {
              const programUrl = safeOfficialSourceUrl(evidence.sourceUrl);
              return programUrl ? <p key={programUrl}>Program page · checked {discoveryTimestamp(evidence.retrievedAt) ?? 'date unavailable'} · <a href={programUrl} target="_blank" rel="noreferrer" className="break-all text-green underline">{programUrl}</a></p> : null;
            })}
            {!lead.discoveryReview && lead.leadType === 'professor_profile' && lead.professorName ? <div className={ui.actions}>
              <form action={acceptLeadAction}><input type="hidden" name="candidateId" value={lead.id}/><button type="submit" className={ui.primaryButton}>Accept for further review</button></form>
              <form action={rejectLeadAction}><input type="hidden" name="candidateId" value={lead.id}/><button type="submit" className={ui.dangerButton}>Reject lead</button></form>
            </div> : null}
          </article>;
        })}
        {professors.map((professor) => {
          const source = safeOfficialSourceUrl(professor.officialProfileUrl);
          const foundRun = runs.find((item) => savedIdsForRun(item, 'professor').includes(professor.stableId));
          const foundAt = foundRun?.state === 'completed' ? foundRun.completedAt ?? foundRun.startedAt : undefined;
          return <article className={ui.panel} key={professor.stableId}><div className={ui.cardTopline}><h3>{professor.name}</h3><span className={ui.tag}>Confirmed professor record · {professor.ownerDecision}</span></div>
            <NewDiscoveryBadge timestamp={foundAt}/>
            <p>{professor.institution} · {professor.researchStatusExplanation}</p>{source ? <a href={source} target="_blank" rel="noreferrer" className="break-all text-green underline">{source}</a> : null}</article>;
        })}
        {!leads.length && !professors.length ? <p className={ui.panel}>No saved lead or professor links were recorded for this run.</p> : null}
      </div>
      <div className="mt-6"><h3 className={ui.sectionTitle}>Linked MSc and application evidence</h3><LinkedMscPages pages={linkedMscProgramEvidence(leads)}/></div>
      <p className="text-sm text-muted">Program links above come from saved lead evidence. Review separately saved program records on <Link href="/programs">Programs</Link>.</p>
    </section>
  </main>;
}
