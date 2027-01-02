import { GoogleSettings } from '../../../src/web/google-signin.tsx';
import { ProfileForm } from '../../../src/web/profile-form.tsx';
import { studyFormats } from '../../../src/domain/academic-background.ts';
import { ResearchHeading } from '../../../src/web/research-heading.tsx';
import type { Metadata } from 'next';
import { saveProfileAction } from '../../actions.ts';
import { createEmptyApplicantProfile, isApplicantProfileIncomplete } from '../../../src/domain/applicant-profile.ts';
import { withOwnerData, requireOwner } from '../../../src/web/owner-data.ts';
import { ui } from '../../../src/web/ui-classes.ts';
import { ResearchPreferencesEditor } from '../../../src/web/research-preferences-editor.tsx';

export const metadata: Metadata = { title: { absolute: 'GradReach | Profile settings' } };

const optional = <span className="font-normal text-muted">(optional)</span>;
const formGrid = 'grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3';

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const [savedProfile, query, session] = await Promise.all([
    withOwnerData((repositories) => repositories.profiles.get('primary')),
    searchParams, requireOwner(),
  ]);
  const profile = savedProfile ?? createEmptyApplicantProfile();
  const { applicant } = profile;
  const { degree, target, englishEvidence, documents, academicBackground } = applicant;
  const setupNeeded = isApplicantProfileIncomplete(savedProfile);
  return <main className="mx-auto min-w-0 max-w-6xl">
    <ResearchHeading title={setupNeeded ? 'Set up your profile' : 'Applicant profile'}
      description="Tell us where you want to study and what interests you. You can update these private details whenever your plans change."
      action="Explore programs" href="/programs"/>
    {query.state === 'saved' ? <p className={ui.note} role="status">Profile saved. <a className="font-semibold underline" href="/workspace">See your matches</a></p> : query.state === 'unavailable' ? <p className={ui.warning} role="status">Profile could not be saved. Check required values and try again.</p> : null}
    {setupNeeded ? <p className={ui.warning} role="status">Complete the required fields below. You can leave optional details blank.</p> : null}
    <div className="mt-5 grid min-w-0 items-start gap-5 xl:grid-cols-[13rem_minmax(0,1fr)]">
    <aside className="min-w-0 space-y-3 xl:sticky xl:top-28">
      <div className="rounded-3xl bg-[#103e33] p-5 text-white">
        <div className="flex items-center gap-3 xl:flex-col xl:text-center">
          <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-[#ffd6b4] text-lg font-semibold text-[#163d32]">{applicant.fullName.trim().slice(0,1).toUpperCase() || 'G'}</span>
          <div className="min-w-0 break-words">
            <p className="font-semibold">{applicant.fullName.trim() || 'Your study profile'}</p>
            <p className="text-sm text-[#bfead9]">{target.intake || 'Choose an intake'}</p>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-2 border-t border-white/25 pt-3 text-center text-xs">
          <div><dt>Countries</dt><dd className="text-2xl font-semibold">{target.countries.length}</dd></div>
          <div><dt>Interests</dt><dd className="text-2xl font-semibold">{target.researchInterests.length}</dd></div>
        </dl>
      </div>
      <nav aria-label="Profile sections" className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-white p-2 sm:grid-cols-3 xl:grid-cols-1">
      {['About you', 'Current degree', 'Study goals', 'English tests', 'Documents', 'Research record'].map((label, index) =>
        <a key={label} className="flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-medium hover:bg-green-soft" href={'#profile-' + index}>
          <span aria-hidden="true" className="text-xs tabular-nums text-muted">0{index + 1}</span>{label}
        </a>)}
      </nav>
      <details className="rounded-2xl border border-line bg-white px-4 text-sm">
        <summary className="py-3 font-semibold">My account ID</summary>
        <code className="block select-all break-all rounded-lg bg-paper p-2">{session.user.id}</code>
        <p className="py-3 text-xs text-muted">Use this GradReach ID for support. It stays the same when you link Google.</p>
      </details>
    </aside>
    <ProfileForm action={saveProfileAction} className={`${ui.stack} w-full`}>
      <section id="profile-0" className={`${ui.panel} scroll-mt-32 target:ring-2 target:ring-green`}>
        <h2 className="mb-5 flex items-center gap-3 text-xl font-bold"><span className="grid size-8 place-items-center rounded-xl bg-green-soft text-sm text-green-dark">1</span>About you</h2>
        <div className={formGrid}>
          <label className={ui.formLabel}>Full name {optional}<input className={ui.input} name="fullName" defaultValue={applicant.fullName} maxLength={160}/></label>
          <label className={ui.formLabel}>Email {optional}<input className={ui.input} name="email" type="email" defaultValue={applicant.email} maxLength={254}/></label>
          <label className={ui.formLabel}>Phone number {optional}<input className={ui.input} name="phone" type="tel" defaultValue={applicant.phone} maxLength={80}/></label>
          <label className={ui.formLabel}>Nationality<input className={ui.input} name="nationality" defaultValue={applicant.nationality} maxLength={100} required/></label>
          <label className={ui.formLabel}>Country of residence {optional}<input className={ui.input} name="residenceCountry" defaultValue={academicBackground?.residenceCountry ?? ''} maxLength={100}/></label>
          <label className={ui.formLabel}>Current location<input className={ui.input} name="currentLocation" defaultValue={applicant.currentLocation} maxLength={160} required/></label>
        </div>
      </section>

      <section id="profile-1" className={`${ui.panel} scroll-mt-32 target:ring-2 target:ring-green`}>
        <h2 className="mb-5 flex items-center gap-3 text-xl font-bold"><span className="grid size-8 place-items-center rounded-xl bg-green-soft text-sm text-green-dark">2</span>Current degree</h2>
        <div className={formGrid}>
          <label className={ui.formLabel}>Degree title<input className={ui.input} name="degreeTitle" defaultValue={degree.title} maxLength={160} required/></label>
          <label className={ui.formLabel}>Institution<input className={ui.input} name="degreeInstitution" defaultValue={degree.institution} maxLength={200} required/></label>
          <label className={ui.formLabel}>Institution country<input className={ui.input} name="degreeCountry" defaultValue={degree.country} maxLength={100} required/></label>
          <label className={ui.formLabel}>Graduation year<input className={ui.input} name="graduationYear" type="number" min="1900" max="2200" step="1" defaultValue={degree.graduationYear ?? ''} required/></label>
          <label className={ui.formLabel}>Classification<input className={ui.input} name="classification" defaultValue={degree.classification} maxLength={100} required/></label>
          <label className={ui.formLabel}>CGPA<input className={ui.input} name="gpa" type="number" min="0" step="any" defaultValue={degree.gpa ?? ''} required/></label>
          <label className={ui.formLabel}>GPA scale {optional}<input className={ui.input} name="gpaScale" type="number" placeholder="For example, 4 or 5" min="0.01" step="any" defaultValue={degree.gpaScale ?? ''}/></label>
          <label className={ui.formLabel}>Grading-scale document path {optional}<input className={ui.input} name="gradingScaleDocument" defaultValue={degree.gradingScaleDocument} maxLength={1000}/></label>
        </div>
      </section>

      <section id="profile-2" className={`${ui.panel} scroll-mt-32 target:ring-2 target:ring-green`}>
        <h2 className="mb-5 flex items-center gap-3 text-xl font-bold"><span className="grid size-8 place-items-center rounded-xl bg-green-soft text-sm text-green-dark">3</span>Study goals</h2>
        <div className={formGrid}>
          <div className="min-w-0 xl:col-span-3"><ResearchPreferencesEditor key={JSON.stringify([target.countries, target.researchInterests])} countries={target.countries} interests={target.researchInterests}/><p className={`${ui.muted} mb-0 mt-2 text-xs`}>Saved preferences control manual and scheduled discovery. Use Add for multiple entries. Save profile also includes your last typed entry. Gemini web searches use your target countries, fields and research interests. Keep private information out of these fields.</p></div>
          <label className={ui.formLabel}>Target degree field(s), comma separated<input className={ui.input} name="fields" defaultValue={target.fields.join(', ')} maxLength={2000} required/></label>
          <label className={ui.formLabel}>Preferred study format {optional}
            <select className={ui.input} name="studyFormat" defaultValue={academicBackground?.studyFormat ?? ''}>
              <option value="">Undecided</option>
              {Object.entries(studyFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className={ui.formLabel}>Target intake<input className={ui.input} name="intake" defaultValue={target.intake} maxLength={120} required/></label>
          <label className={ui.formLabel}>Funding preferences, comma separated<input className={ui.input} name="fundingTypes" defaultValue={target.fundingTypes.join(', ')} maxLength={1000} required/></label>
          <label className={ui.formLabel}>Timezone<input className={ui.input} name="timezone" defaultValue={target.timezone} maxLength={80} required/></label>
          <label className={ui.formLabel}>Maximum annual tuition {optional}<input className={ui.input} name="maxAnnualTuition" type="number" min="0" step="any" defaultValue={target.maxAnnualTuition ?? ''}/></label>
          <label className={ui.formLabel}>Tuition currency (required with a budget)<input className={ui.input} name="tuitionCurrency" pattern="[A-Za-z]{3}" placeholder="USD, EUR or GBP" defaultValue={target.tuitionCurrency} maxLength={3}/></label>
        </div>
      </section>

      <section id="profile-3" className={`${ui.panel} scroll-mt-32 target:ring-2 target:ring-green`}>
        <h2 className="mb-5 flex items-center gap-3 text-xl font-bold"><span className="grid size-8 place-items-center rounded-xl bg-green-soft text-sm text-green-dark">4</span>English tests</h2>
        <div className={formGrid}>
          <label className={ui.formLabel}>Test status {optional}<input className={ui.input} name="testStatus" defaultValue={englishEvidence.testStatus} maxLength={80}/></label>
          <label className={ui.formLabel}>Test name {optional}<input className={ui.input} name="testName" defaultValue={englishEvidence.testName} maxLength={100}/></label>
          <label className={ui.formLabel}>Score {optional}<input className={ui.input} name="testScore" defaultValue={englishEvidence.score} maxLength={80}/></label>
          <label className={ui.formLabel}>Test date {optional}<input className={ui.input} name="testDate" type="date" defaultValue={englishEvidence.testDate} maxLength={40}/></label>
          <label className={ui.formLabel}>Medium-of-instruction letter path {optional}<input className={ui.input} name="mediumOfInstructionLetter" defaultValue={englishEvidence.mediumOfInstructionLetter} maxLength={1000}/></label>
        </div>
      </section>

      <section id="profile-4" className={`${ui.panel} scroll-mt-32 target:ring-2 target:ring-green`}>
        <h2 className="mb-5 flex items-center gap-3 text-xl font-bold"><span className="grid size-8 place-items-center rounded-xl bg-green-soft text-sm text-green-dark">5</span>Documents</h2>
        <p>All paths and links are optional. A transcript is not needed to save this profile.</p>
        <div className={formGrid}>
          <label className={ui.formLabel}>CV file path {optional}<input className={ui.input} name="academicCvPath" defaultValue={documents.academicCvPath} maxLength={1000}/></label>
          <label className={ui.formLabel}>Transcript file path {optional}<input className={ui.input} name="transcriptPath" defaultValue={documents.transcriptPath} maxLength={1000}/></label>
          <label className={ui.formLabel}>Portfolio URL {optional}<input className={ui.input} name="portfolioUrl" type="url" defaultValue={documents.portfolioUrl} maxLength={2000}/></label>
          <label className={ui.formLabel}>GitHub URL {optional}<input className={ui.input} name="githubUrl" type="url" defaultValue={documents.githubUrl} maxLength={2000}/></label>
          <label className={`${ui.formLabel} xl:col-span-2`}>Project URLs, comma separated {optional}<textarea className={ui.input} name="projectUrls" defaultValue={documents.projectUrls.join(', ')} maxLength={5000}/></label>
        </div>
      </section>

      <section id="profile-5" className={ui.panel + ' scroll-mt-32'}>
        <h2 className="flex items-center gap-3 text-xl font-bold"><span className="grid size-8 place-items-center rounded-xl bg-green-soft text-sm text-green-dark">6</span>Research record</h2>
        <p className="my-3 text-sm text-muted">These optional notes stay out of web searches. Leave them blank if you’re just starting out.</p>
        <div className="grid gap-4 md:grid-cols-2">
          <label className={ui.formLabel}>Research experience
            <textarea className={ui.textarea} rows={5} name="researchExperience" maxLength={2000}
              placeholder="Describe a project, your role, methods and findings." defaultValue={academicBackground?.researchExperience ?? ''}/>
          </label>
          <label className={ui.formLabel}>Publications and presentations
            <textarea className={ui.textarea} rows={5} name="publications" maxLength={2000}
              placeholder="List titles, dates and publication status, one per line." defaultValue={academicBackground?.publications ?? ''}/>
          </label>
        </div>
      </section>

      <button className={`${ui.primaryButton} justify-self-start`} type="submit">Save profile</button>
      <p className={`${ui.muted} m-0 text-sm`}>Saving profile settings does not verify leads, change approvals, or send email.</p>
    </ProfileForm>
    </div>
    {query.state === 'google-expired' && <p role="alert" className={ui.warning}>The Google link request expired. Confirm your password again and choose the same Google address within five minutes.</p>}
    <GoogleSettings failed={query.state === 'google-error'}/>
  </main>;
}
