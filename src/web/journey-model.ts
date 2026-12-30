import { createEmptyApplicantProfile, isApplicantProfileIncomplete, type ApplicantProfile } from '../domain/applicant-profile.ts';
import { assessOpportunityFit, type ProgramRecord } from '../domain/program-assessment.ts';
import { matchingResearchInterests } from '../domain/research-interest-match.ts';
import type { GradReachRepositories } from '../infrastructure/mongo-storage.ts';
import { safeOfficialSourceUrl } from './safe-source-url.ts';

export const tasks = [
  ['deadline', 'Confirm the deadline on the official site'],
  ['requirements', 'Check eligibility and entry requirements'],
  ['documents', 'Gather transcripts and supporting documents'],
  ['apply', 'Confirm how and where to apply on the official site'],
] as const;
export const labels = { msc_program: 'MSc', scholarship: 'Scholarship', company_graduate_program: 'Graduate scheme' };

export function matchItem(program: ProgramRecord, profile: ApplicantProfile) {
  const fit = assessOpportunityFit(program, profile);
  const target = profile.applicant.target;
  const interests = matchingResearchInterests(program.sourceEvidence?.excerpt ?? '', target.researchInterests);
  const country = target.countries.some(value => value.toLowerCase() === program.country.toLowerCase());
  const field = program.field?.trim().toLowerCase();
  const fieldMatch = field && target.fields.some(value => value.toLowerCase().includes(field) || field.includes(value.toLowerCase()));
  const instructions = program.applicationInstructions;
  const applicationSource = safeOfficialSourceUrl(instructions?.evidence.sourceUrl);
  const deadline = program.deadline;
  const deadlineSource = safeOfficialSourceUrl(deadline?.evidence.sourceUrl);
  return {
    id: program.id, name: program.name, institution: program.institution, country: program.country,
    field: program.field ?? '', kind: program.type ?? program.kind ?? 'msc_program',
    funding: Boolean(program.fundingDetails || program.fundingRoutes?.length),
    date: deadlineSource && deadline ? deadline.date : '',
    reviewed: deadline?.evidence.verification === 'reviewed' && !deadline.evidence.uncertainty.trim(),
    source: safeOfficialSourceUrl(program.sourceEvidence?.sourceUrl) ?? '',
    deadlineSource: deadlineSource ?? '', interests,
    instructions: instructions && applicationSource ? {
      text: instructions.summary, url: applicationSource, checked: instructions.evidence.checkedAt.slice(0, 10),
      reviewed: instructions.evidence.verification === 'reviewed' && !instructions.evidence.uncertainty.trim(),
    } : null,
    reason: fit.outcome === 'not_a_fit' ? 'Outside your preferred field or countries.'
      : interests.length ? 'The source mentions your interest in ' + interests.join(', ') + '. Check eligibility separately.'
      : fieldMatch ? 'Matches your preferred field. Check the entry requirements.'
      : country ? 'In one of your preferred countries. Check the entry requirements.'
      : 'Compare the requirements with your profile before applying.',
    rank: fit.outcome === 'not_a_fit' ? 4 : interests.length ? 0 : fieldMatch ? 1 : country ? 2 : 3,
    rejected: program.reviewStatus === 'rejected',
  };
}

export type Match = ReturnType<typeof matchItem>;

export async function loadMatchFeed(repositories: Pick<GradReachRepositories, 'profiles' | 'opportunities' | 'journey'>) {
  const [saved, programs, progress] = await Promise.all([
    repositories.profiles.get('primary'), repositories.opportunities.list(), repositories.journey.list(),
  ]);
  const profile = saved ?? createEmptyApplicantProfile();
  const { fields, countries, researchInterests } = profile.applicant.target;
  return { items: programs.map(program => matchItem(program, profile)), progress,
    setup: isApplicantProfileIncomplete(saved), fields, countries, interests: researchInterests };
}
