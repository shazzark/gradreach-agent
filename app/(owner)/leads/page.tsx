import type { Metadata } from 'next';
import { LeadBrowser } from '../../../src/web/lead-browser.tsx';
import { withOwnerData } from '../../../src/web/owner-data.ts';
import { discoveryFreshness, savedIdsForRun } from '../../../src/web/discovery-freshness.ts';
import { getOwnerWorkspace } from '../../../src/web/owner-data.ts';

export const metadata: Metadata = { title: { absolute: 'GradReach | Leads and evidence' } };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ region?: string; type?: string; status?: string; state?: string; freshness?: string; run?: string }> }) {
  const [{ profile, candidates, triage, discoveryChecks }, runs, query] = await Promise.all([getOwnerWorkspace(), withOwnerData((repositories) => repositories.discoveryRuns.list(100)), searchParams]);
  const region = query.region && profile.applicant.target.countries.includes(query.region) ? query.region : undefined;
  const freshness = discoveryFreshness(runs, 'lead');
  const selectedRun = query.run && query.run.length <= 512
    ? await withOwnerData((repositories) => repositories.discoveryRuns.get(query.run!))
    : undefined;
  const childRuns = selectedRun?.countryOutcomes?.length
    ? await withOwnerData((repositories) => Promise.all(selectedRun.countryOutcomes!.map((outcome) => repositories.discoveryRuns.get(outcome.runId))))
    : [];
  const runIds = selectedRun ? new Set([
    ...savedIdsForRun(selectedRun, 'lead'),
    ...childRuns.flatMap((run) => run ? savedIdsForRun(run, 'lead') : []),
  ]) : query.run ? new Set<string>() : undefined;
  return <LeadBrowser regions={profile.applicant.target.countries} candidates={candidates} triage={triage} discoveryChecks={discoveryChecks} selectedRegion={region} selectedType={query.type} selectedStatus={query.status} state={query.state} freshness={freshness} selectedFreshness={query.freshness} selectedRun={query.run} runIds={runIds}/>;
}
