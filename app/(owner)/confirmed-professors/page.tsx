import type { Metadata } from 'next';
import { discoveryFreshness, matchesDiscoveryFreshness } from '../../../src/web/discovery-freshness.ts';
import { NewDiscoveryBadge } from '../../../src/web/new-discovery-badge.tsx';
import { withOwnerData } from '../../../src/web/owner-data.ts';
import { ui } from '../../../src/web/ui-classes.ts';

export const metadata: Metadata = { title: { absolute: 'GradReach | Confirmed professors' } };

export default async function ConfirmedProfessorsPage({ searchParams }: { searchParams: Promise<{ freshness?: string }> }) {
  const [saved, runs, query] = await Promise.all([
    withOwnerData((repositories) => repositories.confirmedProfessors.list()),
    withOwnerData((repositories) => repositories.discoveryRuns.list(100)), searchParams,
  ]);
  const freshness = discoveryFreshness(runs, 'professor');
  const visibleSaved = saved.filter((professor) => matchesDiscoveryFreshness(professor.stableId, query.freshness, freshness));
  return <main className="min-w-0">
    <div className={ui.pageHead}>
      <div><p className={ui.eyebrow}>Discovery library</p><h1 className={ui.pageTitle}>Confirmed professors</h1><p className={ui.pageDescription}>People whose names and academic roles were confirmed from official profile pages. Confirmation is separate from research-interest fit and lead qualification.</p></div>
    </div>

    <form method="get" action="/confirmed-professors" className={`${ui.panel} flex flex-wrap items-end gap-3`}>
      <label className={ui.formLabel}>When found<select className={ui.input} name="freshness" defaultValue={query.freshness ?? 'all'}><option value="all">All</option><option value="last">New from last run</option><option value="week">New in last 7 days</option></select></label>
      <button className={ui.secondaryButton} type="submit">Apply filter</button>
    </form>
    <section className={`${ui.section}`} aria-label="Saved confirmed professors">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><h2 className={ui.sectionTitle}>Saved in MongoDB</h2><span className={ui.eyebrow}>{visibleSaved.length} confirmed {visibleSaved.length === 1 ? 'professor' : 'professors'}</span></div>
      {visibleSaved.length ? <div className={ui.grid}>{visibleSaved.map((professor) => <article className={ui.panel} key={professor.stableId}>
        <div className={ui.cardTopline}><div><p className={ui.eyebrow}>{professor.country} · {professor.institution}</p><h3 className="mb-0 mt-1 font-display text-lg font-bold">{professor.name}</h3></div><span className={`${ui.tag} ${ui.professorTag}`}>Confirmed professor</span></div>
        <NewDiscoveryBadge timestamp={freshness.timestamps.get(professor.stableId)}/><p className="mt-3 text-sm text-muted">Research status: {professor.researchStatus.replaceAll('_', ' ')}. Review: {professor.ownerDecision}.</p>
        <a className="break-all text-sm font-semibold text-green underline" href={professor.officialProfileUrl} target="_blank" rel="noreferrer">Open official profile</a>
        {professor.researchEvidence.length ? <ul className="mt-3 list-disc pl-5">{professor.researchEvidence.map((evidence, index) => <li key={`${evidence.sourceUrl}-${index}`}><a className="break-all text-sm text-green underline" href={evidence.sourceUrl} target="_blank" rel="noreferrer">Official research evidence</a><p className="text-sm text-muted">{evidence.quote}</p></li>)}</ul> : null}
        <p className="mb-0 mt-2 text-xs text-muted">Not approved for outreach, queued, or sent.</p>
      </article>)}</div> : <p className={ui.panel}>No saved professors match this filter.</p>}
    </section>

  </main>;
}
