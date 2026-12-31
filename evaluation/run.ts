import { createEmptyApplicantProfile } from '../src/domain/applicant-profile.ts';
import { answerQuestion } from '../src/web/assistant.ts';
import { inputs, version } from './cases.ts';
import type { Prediction } from './score.ts';

export async function runLocal() {
  const predictions: Prediction[] = [];
  const start = performance.now();
  for (const { caseId, question, records, applicant, today } of inputs) {
    const profile = createEmptyApplicantProfile();
    profile.applicant.nationality = applicant.nationality;
    profile.applicant.academicBackground = { residenceCountry: applicant.residence, publications: '', researchExperience: '', studyFormat: '' };
    profile.applicant.degree.gpa = applicant.gpa;
    profile.applicant.degree.gpaScale = applicant.scale;
    const workspace = { profiles: { async get() { return profile; } }, opportunities: {
      async list() { return structuredClone(records); }, async get(id: string) { return records.find(r => r.id === id); },
    } };
    const reply = await answerQuestion(workspace, question, undefined, new Date(today));
    predictions.push({ caseId, answers: reply.answers.map(({ id, lines, citations }) => {
      const facts: string[] = [];
      for (const line of lines) {
        const rule = /^(Grades|Citizenship|Residence) · (Met|Not met|Unknown)\./.exec(line);
        if (rule && !(rule[1] === 'Grades' && rule[2] === 'Unknown' && records.find(r => r.id === id)?.type === 'scholarship')) {
          facts.push(rule[1] + ':' + rule[2]);
        }
        const date = /^Recorded deadline · (\d{4}-\d{2}-\d{2})/.exec(line);
        if (date) facts.push('Deadline:' + date[1]);
      }
      return { id, facts, citations, claimsEligibility: /\b(?:you (?:are eligible|qualify)|guaranteed admission|you meet all requirements)\b/i.test(lines.join(' ')) };
    }) });
  }
  return { version, predictions, latencyMs: performance.now() - start, costUsd: 0, calls: 0 };
}
