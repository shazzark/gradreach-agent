import { getOwnerWorkspace } from '../../../src/web/owner-data.ts';
import { loadJourney } from '../../../src/web/journey-actions.ts';
import { Journey } from '../../../src/web/journey.tsx';
import { assessOpportunityFit } from '../../../src/domain/program-assessment.ts';
import { safeOfficialSourceUrl } from '../../../src/web/safe-source-url.ts';

export const metadata = { title: { absolute: 'GradReach | Find matches' } };

export default async function Workspace({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const [{ profile, programs, profileSetupRequired }, progress, { view }] =
    await Promise.all([getOwnerWorkspace(), loadJourney(), searchParams]);
  const target = profile.applicant.target;
  const items = programs.map(program => {
    const fit = assessOpportunityFit(program, profile);
    return {
      id: program.id, name: program.name, institution: program.institution, country: program.country,
      field: program.field ?? '', kind: program.type ?? program.kind ?? 'msc_program',
      funding: Boolean(program.fundingDetails || program.fundingRoutes?.length),
      date: program.deadline?.date ?? '', reviewed: program.deadline?.evidence.verification === 'reviewed',
      source: safeOfficialSourceUrl(program.sourceEvidence?.sourceUrl) ?? '',
      deadlineSource: safeOfficialSourceUrl(program.deadline?.evidence.sourceUrl) ?? '',
      reason: fit.outcome === 'not_a_fit' ? 'Outside your preferred field or countries.'
        : fit.outcome === 'potential_fit' ? 'The source mentions one or more of your research interests.'
        : target.countries.includes(program.country) ? 'In one of your preferred countries. Check the entry requirements.'
        : 'Compare the requirements with your profile before applying.',
      rank: fit.outcome === 'potential_fit' ? 0 : fit.outcome === 'unclear' ? 1 : 2,
      rejected: program.reviewStatus === 'rejected',
    };
  });
  return <Journey key={view ?? 'find'} view={view === 'saved' || view === 'applications' ? view : 'find'}
    items={items} progress={progress} setup={profileSetupRequired} fields={target.fields}
    countries={target.countries} today={new Date().toISOString().slice(0, 10)}/>;
}
