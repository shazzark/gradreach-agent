import type { ProgramPageEvidence } from '../application/program-page-evidence.ts';
import { safeOfficialSourceUrl } from './safe-source-url.ts';
import { ui } from './ui-classes.ts';

/** Shows only excerpts saved from a fetched linked page, without asserting eligibility. */
export function LinkedMscPages({ pages }: { pages: ProgramPageEvidence[] }) {
  if (!pages.length) return <p className={ui.muted}>No linked MSc pages with saved source evidence were found.</p>;
  return <div className={ui.list}>{pages.map((page, index) => {
    const source = safeOfficialSourceUrl(page.sourceUrl);
    if (!source) return null;
    return <article className={ui.panel} key={`${page.candidateId}-${source}-${index}`}>
      <div className={ui.cardTopline}>
        <strong>Linked MSc page · Search region {page.country || 'unknown'}</strong>
        <span className={ui.status}>{page.unverifiedHost ? 'Unverified host · human review' : page.verification === 'reviewed' ? 'Source reviewed' : 'Needs human review'}</span>
      </div>
      <p className="text-sm text-muted">Linked from {page.professorName ? `${page.professorName}’s saved lead` : 'a saved discovery lead'}. The association and eligibility require review.</p>
      <p className="text-sm">{page.excerpt}</p>
      <p className="text-sm">{page.mentionsApplicationInstructions
        ? 'The saved excerpt mentions how to apply. Check the source for current instructions.'
        : 'How to apply: not established from the saved excerpt.'}</p>
      <p className="text-xs text-muted">Source checked <time dateTime={page.checkedAt}>{page.checkedAt}</time> · <a className="break-all font-semibold text-green underline" href={source} target="_blank" rel="noopener noreferrer">Open source</a></p>
    </article>;
  })}</div>;
}
