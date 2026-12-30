import { needsRecheck } from '../domain/evidence-freshness.ts';
import type { ApplicantProfile } from '../domain/applicant-profile.ts';
import { assessProgram, scholarshipChecks, type AssessmentFinding, type ProgramRecord } from '../domain/program-assessment.ts';
import { reviewedRequirements } from '../domain/reviewed-requirements.ts';
import { safeOfficialSourceUrl } from './safe-source-url.ts';

export function matchPriority(program: ProgramRecord, profile: ApplicantProfile, now: Date, outside: boolean) {
  const source = program.sourceEvidence;
  const stale = needsRecheck(program, now);
  const reviewed = !stale && program.reviewStatus === 'approved' && source?.verification === 'reviewed' &&
    !source.uncertainty.trim() && Boolean(safeOfficialSourceUrl(source.sourceUrl)) && Date.parse(source.checkedAt) <= now.getTime();
  const kind = program.type ?? program.kind ?? 'msc_program';
  const strengths: string[] = [];
  const gaps: string[] = [];
  const unknown: string[] = [];
  let expired = false;

  function check(label: string, fact: AssessmentFinding, shortfall: string, success: string) {
    if (fact.outcome === 'eligible') strengths.push(success);
    else if (fact.outcome === 'ineligible') gaps.push(shortfall);
    else unknown.push(label);
  }

  if (reviewed && kind !== 'company_graduate_program') {
    const award = scholarshipChecks(program, profile, now);
    const result = award ?? assessProgram({ program, profile, assessedAt: now.toISOString() });
    const grades = 'Grades' in result ? result.Grades : result.admissions;
    const english = 'English' in result ? result.English : result.english;
    const deadline = 'Deadline' in result ? result.Deadline : result.deadline;
    expired = deadline.outcome === 'ineligible';
    if (expired) gaps.push('The recorded deadline has passed. Check the next intake.');
    if (deadline.outcome === 'unclear') unknown.push('deadline');
    check('grades', grades, 'Your recorded grades fall below a stated minimum.', 'Grades meet the recorded minimum.');
    check('English score', english, 'Your English score is below the recorded minimum.', 'English score meets the minimum.');
    if ('Residence' in result) {
      check('residence', result.Residence, 'Your residence differs from the award requirement.', 'Residence matches.');
      check('citizenship', result.Citizenship, 'Your citizenship differs from the award requirement.', 'Citizenship matches.');
    } else {
      check('intake', result.intake, 'The intake differs from your target.', 'Intake matches.');
      const tuition = program.tuition ?? reviewedRequirements(program).tuition;
      const limit = profile.applicant.target.maxAnnualTuition;
      const amount = tuition && limit !== null && tuition.amount > limit
        ? ' by ' + tuition.currency.toUpperCase() + ' ' + (tuition.amount - limit).toLocaleString('en', { maximumFractionDigits: 2 }) : '';
      check('annual tuition', result.tuition, 'Annual tuition exceeds your budget' + amount + ' before funding.', 'Tuition fits your annual budget.');
      check('funding eligibility', result.funding, 'No reviewed funding route meets your recorded criteria and preferences.', 'A funding route matches your criteria. Confirm availability.');
    }
  }
  const uncertain = stale || Boolean(source?.uncertainty.trim()) || !safeOfficialSourceUrl(source?.sourceUrl);
  const group = expired ? 5 : uncertain ? 4 : outside ? 3 : gaps.length ? 2 : reviewed ? 0 : 1;
  return { stale, group, strengths, gaps, unknown, checked: reviewed ? source.checkedAt.slice(0, 10) : '' };
}
