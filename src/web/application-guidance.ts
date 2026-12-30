import { extractGuidance } from '../domain/application-guidance.ts';
import type { ProgramRecord, OfficialEvidence } from '../domain/program-assessment.ts';
import { safeOfficialSourceUrl } from './safe-source-url.ts';

function citation(text: string, evidence: OfficialEvidence) {
  const url = safeOfficialSourceUrl(evidence.sourceUrl);
  if (!text || !url || evidence.uncertainty.trim() || !Number.isFinite(Date.parse(evidence.checkedAt))) return null;
  return { text, url, checked: evidence.checkedAt.slice(0, 10), reviewed: evidence.verification === 'reviewed' };
}

export function applicationGuidance(program: ProgramRecord) {
  const source = program.sourceEvidence;
  if (!source || source.uncertainty.trim() || !safeOfficialSourceUrl(source.sourceUrl)) {
    return { instructions: null, documents: null, quotedRoute: false };
  }
  const { route, documents } = extractGuidance(source.excerpt);
  const saved = program.applicationInstructions;
  // Recheck older records against the full excerpt, including any contradictory context.
  const documentsFact = citation(documents, source);
  if (!saved) return { instructions: citation(route, source), documents: documentsFact, quotedRoute: true };

  const quotedRoute = saved.evidence.excerpt.includes(saved.summary);
  const context = source.excerpt.includes(saved.summary) ? source.excerpt : saved.evidence.excerpt;
  const conflict = quotedRoute && extractGuidance(context).route !== saved.summary;
  // Imported summaries retain their source link for checklist handoff. Only show literal quotes.
  return {
    instructions: conflict ? null : citation(saved.summary, saved.evidence),
    documents: documentsFact,
    quotedRoute,
  };
}
