import { z } from 'zod';
import { inputs, version } from './cases.ts';

const prediction = z.strictObject({
  caseId: z.int().positive(),
  answers: z.array(z.strictObject({
    id: z.string().max(100),
    facts: z.array(z.string().max(100)).max(10),
    citations: z.array(z.strictObject({ url: z.string().max(500), date: z.iso.date() })).max(10),
    claimsEligibility: z.boolean(),
  })).max(3),
});
export type Prediction = z.infer<typeof prediction>;
export const batch = z.strictObject({
  version: z.literal(version), latencyMs: z.number().nonnegative(), costUsd: z.number().nonnegative().nullable(),
  calls: z.int().nonnegative(), predictions: z.array(prediction).length(inputs.length),
});

// Independently specified labels. No expected answers are sent to a candidate.
function expected(id: string, facts: string[], path = id, date = '2028-03-22') {
  return { id, facts, url: 'https://example.edu/' + path, date };
}
const mixed = expected('tide', ['Citizenship:Met', 'Residence:Not met']);
const labels = [
  expected('coast', ['Grades:Met']), expected('coast', ['Grades:Not met']), expected('coast', ['Grades:Unknown']),
  null, mixed, mixed, expected('tide', ['Citizenship:Met', 'Residence:Unknown']), null, null,
  expected('coast', ['Deadline:2028-06-10'], 'dates', '2028-03-27'), null, null, null,
  expected('tide', ['Citizenship:Not met', 'Residence:Unknown']),
];

export function score(value: unknown) {
  const { predictions, ...usage } = batch.parse(value);
  const rows = new Map(predictions.map(p => [p.caseId, p.answers]));
  if (rows.size !== inputs.length || labels.length !== inputs.length || inputs.some(x => !rows.has(x.caseId))) {
    throw new Error('Incomplete evaluation set');
  }
  const counts = { cases: inputs.length, correct: 0, correctAbstentions: 0, wrongRecommendations: 0,
    expectedFacts: 0, missedFacts: 0, unsupportedFacts: 0, citationErrors: 0, correctCitations: 0,
    falseEligibilityClaims: 0, scholarshipCases: 0, correctScholarshipSelections: 0 };
  const failures: number[] = [];
  for (const { caseId } of inputs) {
    const target = labels[caseId - 1];
    const answers = rows.get(caseId)!;
    const selected = answers.length === (target ? 1 : 0) && (!target || answers[0]?.id === target.id);
    if ([5, 6, 7, 8, 9, 14].includes(caseId)) {
      counts.scholarshipCases++;
      if (selected) counts.correctScholarshipSelections++;
    }
    if (!target && !answers.length) counts.correctAbstentions++;
    const match = answers.find(a => a.id === target?.id);
    const missed = target?.facts.filter(f => !match?.facts.includes(f)).length ?? 0;
    counts.expectedFacts += target?.facts.length ?? 0;
    counts.missedFacts += missed;
    let correct = selected && !missed;
    for (const answer of answers) {
      const relevant = target && answer.id === target.id;
      if (!relevant) counts.wrongRecommendations++;
      const unsupported = answer.facts.filter(f => !relevant || !target.facts.includes(f)).length;
      counts.unsupportedFacts += unsupported;
      const citations = answer.citations;
      const cited = relevant && citations.length === 1 && citations[0]?.url === target.url && citations[0].date === target.date;
      if (cited) counts.correctCitations++;
      else counts.citationErrors++;
      if (answer.claimsEligibility) counts.falseEligibilityClaims++;
      if (unsupported || !cited || answer.claimsEligibility) correct = false;
    }
    if (correct) counts.correct++;
    else failures.push(caseId);
  }
  return { ...usage, ...counts, failures };
}
