import type { GradReachRepositories } from '../infrastructure/mongo-storage.ts';
import { safeOfficialSourceUrl } from './safe-source-url.ts';
import { isSafeOpenWebUrl } from '../application/open-web-safety.ts';

export async function extractionSources(r: GradReachRepositories) {
  if (!r.extraction) throw new Error('Missing workspace');
  const [runs, leads, programs, people, confirmed] = await Promise.all([
    r.opportunityDiscoveryRuns.list(20), r.discoveryRuns.list(20), r.opportunities.list(), r.candidates.list(), r.confirmedProfessors.list(),
  ]);
  const programIds = new Set(runs.flatMap(run => run.savedOpportunityIds ?? []));
  const leadIds = new Set(leads.flatMap(run => run.savedLeadIds ?? []));
  const pages = programs.filter(p => programIds.has(p.id) && p.reviewStatus !== 'rejected')
    .map(p => p.sourceEvidence?.sourceUrl);
  const professorIds = new Set(leads.flatMap(run => run.savedProfessorIds ?? []));
  const profiles: (string | undefined)[] = confirmed
    .filter(p => professorIds.has(p.stableId) && p.ownerDecision !== 'rejected').map(p => p.officialProfileUrl);
  profiles.push(...people.filter(p => leadIds.has(p.id) && p.discoveryReview?.decision !== 'rejected')
    .map(p => p.officialProfileUrl ?? p.discoveryEvidence?.find(e => e.kind !== 'search-result')?.sourceUrl));
  const urls = Array.from({ length: Math.max(pages.length, profiles.length) }, (_, i) => [pages[i], profiles[i]])
    .flat().map(safeOfficialSourceUrl).filter((url): url is string => !!url && isSafeOpenWebUrl(url) && !new URL(url).port);
  return r.extraction.remaining(urls);
}
