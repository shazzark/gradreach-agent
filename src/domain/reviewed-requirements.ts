import type { OfficialEvidence, ProgramRecord } from './program-assessment.ts';

// Reuse complete statements from the reviewed page. Never interpret search snippets or a generated summary.
export function reviewedRequirements(program: ProgramRecord) {
  const source = program.sourceEvidence;
  if (!source || program.reviewStatus !== 'approved' || source.verification !== 'reviewed' ||
      source.uncertainty.trim() || /\b(?:ignore|override|disregard|system prompt|except|unless|waiver|waived)\b/i.test(source.excerpt)) return {};
  const sentences = source.excerpt.split(/(?<=[.!?])\s+/).map(s => s.trim());
  function single(topic: RegExp, pattern: RegExp) {
    const relevant = sentences.filter(s => topic.test(s));
    return relevant.length === 1 ? relevant[0]?.match(pattern) : undefined;
  }
  const evidence = (match: RegExpMatchArray): OfficialEvidence => ({ ...source, excerpt: match[0] });
  const grade = single(/\bgpa\b/i, /^(?:Minimum GPA: |Applicants must have a minimum GPA of )(\d+(?:\.\d+)?)\s*(?:\/|out of)\s*(\d+(?:\.\d+)?)\.$/i);
  const fee = single(/\b(?:tuition|fees?)\b/i, /^Annual tuition(?: fees?)?: ([A-Z]{3}) (\d+(?:\.\d{1,2})?)\.$/i);
  const residence = single(/\b(?:residen\w*|reside|domicile\w*)\b/i, /^Applicants must reside in ([\p{L} '-]{2,80})\.$/iu);
  const citizenship = single(/\b(?:citizens?\w*|nationalit\w*)\b/i, /^Applicants must be citizens of ([\p{L} '-]{2,80})\.$/iu);
  const countryRule = (match: RegExpMatchArray | null | undefined) =>
    match?.[1] && !/\b(?:or|and|for|during|at|when|by|only|the following|an? eligible)\b/i.test(match[1])
      ? { country: match[1].trim(), evidence: evidence(match) } : undefined;
  return {
    admissions: grade ? { minimumGpa: { value: Number(grade[1]), scale: Number(grade[2]) }, evidence: evidence(grade) } : undefined,
    tuition: fee ? { currency: fee[1]!, amount: Number(fee[2]), period: 'annual', evidence: evidence(fee) } : undefined,
    residence: countryRule(residence), citizenship: countryRule(citizenship),
  };
}
