import { matchPriority } from './match-priority.ts';
import { applicationGuidance } from './application-guidance.ts';
import { createEmptyApplicantProfile, isApplicantProfileIncomplete, type ApplicantProfile } from '../domain/applicant-profile.ts';
import { assessProgram, assessOpportunityFit, type ProgramRecord } from '../domain/program-assessment.ts';
import { matchingResearchInterests } from '../domain/research-interest-match.ts';
import type { GradReachRepositories, JourneyItem } from '../infrastructure/mongo-storage.ts';
import { safeOfficialSourceUrl } from './safe-source-url.ts';

export const tasks = [
  ['deadline', 'Confirm the deadline on the official site'],
  ['requirements', 'Check eligibility and entry requirements'],
  ['documents', 'Gather transcripts and supporting documents'],
  ['apply', 'Confirm how and where to apply on the official site'],
] as const;
export const labels = { msc_program: 'MSc', scholarship: 'Scholarship', company_graduate_program: 'Graduate scheme' };

export function matchItem(program: ProgramRecord, profile: ApplicantProfile, now = new Date()) {
  const fit = assessOpportunityFit(program, profile);
  const target = profile.applicant.target;
  const interests = matchingResearchInterests(program.sourceEvidence?.excerpt ?? '', target.researchInterests);
  const country = target.countries.some(value => value.toLowerCase() === program.country.toLowerCase());
  const field = program.field?.trim().toLowerCase();
  const fieldMatch = field && target.fields.some(value => value.toLowerCase().includes(field) || field.includes(value.toLowerCase()));
  const unverified = program.sourceEvidence?.uncertainty?.startsWith('Unverified web source.') ?? false;
  const deadline = program.deadline;
  const deadlineSource = safeOfficialSourceUrl(deadline?.evidence.sourceUrl);
  return {
    id: program.id, name: program.name, institution: program.institution, country: program.country,
    field: program.field ?? '', kind: program.type ?? program.kind ?? 'msc_program',
    intake: program.intake?.trim() ?? '',
    withinBudget: !unverified && Boolean(program.tuition) &&
      assessProgram({ program, profile, assessedAt: now.toISOString() }).tuition.outcome === 'eligible',
    funding: Boolean(program.fundingDetails || program.fundingRoutes?.length),
    date: deadlineSource && deadline ? deadline.date : '',
    unverified,
    reviewed: !unverified && deadline?.evidence.verification === 'reviewed' && !deadline.evidence.uncertainty.trim(),
    source: safeOfficialSourceUrl(program.sourceEvidence?.sourceUrl) ?? '',
    deadlineSource: deadlineSource ?? '', interests,
    ...applicationGuidance(program),
    reason: unverified ? (interests.length ? 'This page mentions ' + interests.join(', ') + '. Eligibility is unverified.' : 'GradReach could not verify this opportunity.')
      : fit.outcome === 'not_a_fit' ? 'Outside your preferred field or countries.'
      : interests.length ? 'The source mentions your interest in ' + interests.join(', ') + '. Check eligibility separately.'
      : fieldMatch ? 'Matches your preferred field. Check the entry requirements.'
      : country ? 'In one of your preferred countries. Check the entry requirements.'
      : 'Compare the requirements with your profile before applying.',
    priority: matchPriority(program, profile, now, fit.outcome === 'not_a_fit'),
    rank: fit.outcome === 'not_a_fit' ? 4 : interests.length ? 0 : fieldMatch ? 1 : country ? 2 : 3,
    rejected: program.reviewStatus === 'rejected',
  };
}

export type Match = ReturnType<typeof matchItem>;

export function compareMatches(a: Match, b: Match) {
  return a.priority.group - b.priority.group || a.rank - b.rank ||
    b.interests.length - a.interests.length || a.priority.gaps.length - b.priority.gaps.length ||
    b.priority.strengths.length - a.priority.strengths.length ||
    (a.date || 'z').localeCompare(b.date || 'z') || a.id.localeCompare(b.id);
}

export async function loadMatchFeed(repositories: Pick<GradReachRepositories, 'profiles' | 'opportunities' | 'journey'>) {
  const [saved, programs, progress] = await Promise.all([
    repositories.profiles.get('primary'), repositories.opportunities.list(), repositories.journey.list(),
  ]);
  const profile = saved ?? createEmptyApplicantProfile();
  const { fields, countries, researchInterests } = profile.applicant.target;
  const now = new Date();
  return { items: programs.map(program => matchItem(program, profile, now)), progress,
    setup: isApplicantProfileIncomplete(saved), fields, countries, interests: researchInterests };
}

/** Completing preparation never records a submission or implies that a portal is open. */
export function applicationHandoff(item: Match, entry: Pick<JourneyItem, 'started' | 'done' | 'plan'> | undefined, today: string) {
  if (item.rejected || !entry?.started || (entry.plan && entry.plan.stage !== 'preparing') || !tasks.every(([key]) => entry.done.includes(key))) return null;
  if (item.unverified) return {
    title: 'Verify with the institution', href: item.source || '/programs', label: 'Check source',
    detail: 'Confirm this opportunity independently with the institution. Do not send documents or payments through an unverified page.',
  };
  const url = item.instructions?.url || item.source;
  if (!url) return {
    title: 'Find the official application page', href: '/programs', label: 'Review program sources',
    detail: 'No application link is on file. Check the source before sharing documents.',
  };
  const past = item.date && item.date.slice(0, 10) < today;
  return {
    title: past ? 'Check the next intake' : 'Continue on the official site',
    href: url,
    label: past ? 'Check current dates ↗' : 'Open official site ↗',
    detail: past ? 'The recorded deadline has passed. Check whether a new intake is open.'
      : 'Confirm the deadline and follow the provider’s instructions to submit your application.',
  };
}
