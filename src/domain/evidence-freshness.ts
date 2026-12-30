import type { ProgramRecord } from './program-assessment.ts';

export const evidenceLifetime = 30 * 24 * 60 * 60 * 1000;

export function needsRecheck(program: ProgramRecord, now: Date) {
  if (!program.sourceEvidence) return true;
  const sources = [program.sourceEvidence, program.english?.evidence, program.admissions?.evidence,
    program.deadline?.evidence, program.tuition?.evidence, program.applicationInstructions?.evidence,
    program.eligibility?.evidence, program.fundingDetails?.evidence, program.compensation?.evidence,
    ...(program.fundingRoutes ?? []).map(route => route.evidence)];
  return sources.some(source => {
    if (!source) return false;
    const age = now.getTime() - Date.parse(source.checkedAt);
    return !Number.isFinite(age) || age < 0 || age >= evidenceLifetime;
  });
}

// A refresh must never replace manually supplied admissions, fee or funding details.
export function canRefresh(record: ProgramRecord, now: Date) {
  const source = record.sourceEvidence;
  return /^opportunity-[a-f0-9]{32}$/.test(record.id) && record.reviewStatus === 'approved' &&
    source?.verification === 'reviewed' && !source.uncertainty.trim() && Date.parse(source.checkedAt) <= now.getTime() - evidenceLifetime &&
    !record.admissions && !record.english && !record.tuition && !record.fundingRoutes && !record.intake &&
    [record.applicationInstructions, record.fundingDetails, record.eligibility, record.deadline, record.compensation]
      .every(detail => !detail || (detail.evidence.sourceUrl === source.sourceUrl &&
        !detail.evidence.uncertainty.trim() && source.excerpt.includes(detail.evidence.excerpt)));
}
