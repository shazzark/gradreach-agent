import { WorkspacePreview } from '../src/web/seo/workspace-preview.tsx';
import Link from 'next/link';
import { faq, steps } from '../src/web/seo/content.ts';
import { publicMetadata } from '../src/web/seo/metadata.ts';
import { container, PublicShell } from '../src/web/seo/public-shell.tsx';
import { StructuredData } from '../src/web/seo/structured-data.tsx';

export async function generateMetadata() {
  return publicMetadata('/');
}

const features = [
  ['Country searches', 'Find MSc programs in a saved country and see which research interests appear in the source.'],
  ['Professor profiles', 'Compare a professor’s research with your goals. Follow the evidence back to the university page.'],
  ['Funding options', 'Explore scholarships alongside programs. Check the award conditions and compare published tuition with your budget.'],
  ['Application checklists', 'Keep deadlines, required documents and application instructions together. Pause a checklist without losing completed steps.'],
] as const;

const heading = 'text-balance font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl';
const body = 'mt-4 text-base leading-7 text-muted';
const cta = 'inline-flex min-h-12 items-center justify-center gap-4 rounded-full bg-[#ffb681] px-6 py-3 font-bold text-[#17211d] hover:bg-[#ffdfab]';

export default function WelcomePage() {
  return <PublicShell>
    <StructuredData path="/"/>
    <section className={container + ' grid items-center gap-10 pb-14 pt-8 md:pt-16 lg:grid-cols-[1.1fr_1fr] lg:py-20'}>
      <div className="min-w-0">
        <p className="mb-6 inline-flex items-center gap-2 rounded-full bg-green-soft px-4 py-2 text-sm font-semibold text-green-dark">
          <span aria-hidden="true" className="size-2 rounded-full bg-green"/>Graduate study planner
        </p>
        <h1 className="text-balance font-display text-[clamp(2.5rem,5.4vw,4.8rem)] font-semibold leading-[1.03] tracking-[-.055em]">
          Find your MSc. <span className="block font-serif italic text-green">Plan your next move.</span>
        </h1>
        <p className="mt-6 max-w-lg text-lg leading-7 text-muted">Compare international programs, professors and scholarships in one place. Keep each application on track with a checklist and verified sources.</p>
        <div className="mt-8 flex flex-wrap items-center gap-5">
          <Link className={cta} href="/signup">Create free account <span aria-hidden="true">→</span></Link>
          <Link href="/login" className="py-3 font-semibold underline">Sign in</Link>
        </div>
      </div>
      <WorkspacePreview/>
    </section>

    <section className="bg-[#103f34] text-white">
      <div className={container + ' grid gap-7 py-10 md:grid-cols-3'}>
        {['Tell us your goal', 'Get matched', 'Track deadlines'].map((label,i) => <div key={label} className="flex items-center gap-4">
          <span className="font-serif text-3xl italic text-[#ffb681]">0{i+1}</span>
          <p className="text-lg font-semibold">{label}</p>
        </div>)}
      </div>
    </section>

    <section id="features" className="scroll-mt-32">
      <div className={container + ' py-14 sm:py-20'}>
        <h2 className={heading}>Features for your MSc search</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-5">
          {features.map(([name, text], i) => <div key={name} className={'rounded-3xl p-6 text-[#12392f] sm:p-9 ' + [
            'bg-[#dcf1e4] sm:col-span-3', 'bg-[#ffdfc6] sm:col-span-2',
            'bg-[#ffedc6] sm:col-span-2', 'bg-[#dae8f4] sm:col-span-3',
          ][i]}>
            <h3 className="font-display text-xl font-bold">{name}</h3>
            <p className="mt-3 max-w-md leading-7">{text}</p>
          </div>)}
        </div>
      </div>
    </section>

    <section id="how-it-works" className={container + ' scroll-mt-32 pb-14 sm:pb-20'}>
      <h2 className={heading}>How it works</h2>
      <ol className="mt-8 grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(([name, text], index) => <li key={name}>
          <div className="flex items-center gap-4" aria-hidden="true">
            <span className="grid size-10 place-items-center rounded-full bg-green text-base font-bold text-white">{index + 1}</span>
            <span className="grow border-t border-green/30"/>
          </div>
          <h3 className="mt-4 font-display text-xl font-bold">{name}</h3>
          <p className={body}>{text}</p>
        </li>)}
      </ol>
    </section>

    <div className="bg-green-soft">
      <div className={container + ' grid gap-12 py-14 sm:py-20 lg:grid-cols-2'}>
        <section>
          <h2 className={heading}>How do I find MSc programs in a specific country?</h2>
          <ol className={body + ' list-decimal space-y-3 pl-5 marker:font-bold'}>
            <li>Save the country and your interests in Profile. In Find matches, choose the country and start a search of official program and funding sites.</li>
            <li>Choose a country from your profile and search the web with Gemini for professors who share your research interests.</li>
            <li>Review the leads. Check the original university profile to confirm the professor’s identity and research.</li>
            <li>Open Programs for source-backed application instructions when available. Check the university site for missing details.</li>
          </ol>
        </section>
        <div className="space-y-10">
          <section>
            <h2 className={heading}>How does GradReach verify official sources?</h2>
            <p className={body}>GradReach checks the pages Gemini finds and flags unverified sources. Each supported fact keeps its source URL and the date checked. Open the page to review the evidence before accepting it. Professor leads from unverified hosts go to human review and cannot be drafted or approved.</p>
          </section>
          <section>
            <h2 className={heading}>Security</h2>
            <p className={body}>When you register with a password, a six-digit code verifies your email. Five failed sign-in attempts trigger a temporary lockout. You can reset your password with a one-time email code. Signing out or resetting your password revokes existing sessions. Each account has its own separate workspace.</p>
          </section>
        </div>
      </div>
    </div>

    <section id="faq" className={container + ' scroll-mt-32 grid items-start gap-8 py-14 sm:py-20 md:grid-cols-3'}>
      <h2 className={heading}>Frequently asked questions</h2>
      <div className="divide-y divide-line md:col-span-2">
        {faq.map(([question, answer]) => <div key={question} className="py-6 first:pt-0 last:pb-0">
          <h3 className="text-lg font-bold">{question}</h3>
          <p className="mt-2 text-base leading-7 text-muted">{answer}</p>
        </div>)}
      </div>
    </section>

    <section className="bg-green-dark px-5 py-14 text-center text-white">
      <h2 className={heading}>Start your MSc shortlist</h2>
      <Link className={cta + ' mt-6'} href="/signup">Create free account <span aria-hidden="true">→</span></Link>
    </section>
  </PublicShell>;
}
