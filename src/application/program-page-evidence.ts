import type { ProfessorCandidate } from '../domain/outreach-queue.ts';

/** A quoted, fetched program page linked from a saved lead. It remains review-gated. */
export interface ProgramPageEvidence {
  candidateId: string;
  professorName?: string;
  country: string;
  sourceUrl: string;
  checkedAt: string;
  excerpt: string;
  verification: 'unverified' | 'reviewed';
  unverifiedHost: boolean;
  mentionsApplicationInstructions: boolean;
}

const MSC = /\b(?:m\.?\s?sc\.?|master(?:'s|s)?\s+of\s+science)\b/i;
const APPLICATION = /\b(?:how\s+to\s+apply|application\s+(?:process|instructions|procedure)|apply\s+(?:online|for\s+(?:the|this)\s+(?:program|programme)))\b/i;

/**
 * Surface only text actually retained from a fetched program link. A match is
 * a research lead for human review, not proof of affiliation or eligibility.
 */
export function linkedMscProgramEvidence(candidates: ProfessorCandidate[]): ProgramPageEvidence[] {
  const result: ProgramPageEvidence[] = [];
  for (const candidate of candidates) {
    for (const item of candidate.discoveryEvidence ?? []) {
      if (item.kind !== 'program' || !item.excerpt.trim() || !MSC.test(item.excerpt) ||
          !Number.isFinite(Date.parse(item.retrievedAt))) continue;
      try {
        const url = new URL(item.sourceUrl);
        if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) continue;
      } catch { continue; }
      result.push({
        candidateId: candidate.id,
        ...(candidate.professorName?.trim() ? { professorName: candidate.professorName.trim() } : {}),
        country: item.region || candidate.searchRegion || candidate.country,
        sourceUrl: item.sourceUrl,
        checkedAt: item.retrievedAt,
        excerpt: item.excerpt,
        verification: item.verification,
        unverifiedHost: candidate.evidenceStatus === 'unverified-host',
        mentionsApplicationInstructions: APPLICATION.test(item.excerpt),
      });
    }
  }
  return result;
}
