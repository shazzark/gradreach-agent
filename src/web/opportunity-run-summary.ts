import { searchGuidance } from '../domain/search-notices.ts';
import type { OpportunityDiscoveryRun } from '../domain/opportunity-discovery.ts';

/** Use only account-scoped persisted outcomes. Never interpolate provider responses. */
export function opportunityRunSummary(run: OpportunityDiscoveryRun): string {
  const refresh = run.stopReasons.includes('source_changed') ? 'A saved page changed. Review it again.'
    : run.stopReasons.includes('source_refreshed') ? 'A saved source was rechecked.'
    : run.stopReasons.includes('recheck_failed') ? 'A saved page could not be rechecked. Its previous evidence remains dated.' : '';
  return [outcome(run), refresh, searchGuidance(run)].filter(Boolean).join(' ');
}

function outcome(run: OpportunityDiscoveryRun): string {
  const { counts, state, stopReasons } = run;
  if (state === 'running') return 'Search in progress. Refresh to check again.';
  const saved = counts.saved ? ` Saved for review: ${counts.saved}.` : '';
  if (stopReasons.includes('worker_interrupted')) return 'Search interrupted. Saved results were kept. Start a new search to try again.' + saved;
  if (stopReasons.includes('budget_exhausted')) {
    return 'The daily search budget is used up. Try again on the next discovery day.' + saved;
  }
  if (counts.searches && stopReasons.includes('missing_configuration')) return 'Search configuration needs attention.' + saved;
  if (stopReasons.includes('missing_configuration') || stopReasons.includes('missing_research_interests')) {
    return 'Check your profile for a target country and a research interest.';
  }
  if (stopReasons.includes('provider_failure')) {
    return (state === 'partial' ? 'Some searches failed.' : 'The search service failed.') + ' Try again later.' + saved;
  }
  if (state === 'partial' || state === 'failed') {
    return 'Some official pages could not be checked. Try again later.' + saved;
  }
  if (!counts.searches) return 'No reviewed sources were available for the selected countries.';
  if (!counts.results) return 'No results came back. Try another country or adjust your research interests.';
  if (counts.saved) return 'Search complete.' + saved;
  if (counts.duplicates) return 'No new opportunities. Matching records are already in your library.';
  return 'No new matches passed the source and interest checks. Review the search history below.';
}

export function opportunityElapsed(run: OpportunityDiscoveryRun): string {
  if (!run.completedAt) return '';
  const ms = Date.parse(run.completedAt) - Date.parse(run.startedAt);
  return Number.isFinite(ms) && ms >= 0 ? ` · ${ms} ms` : '';
}
