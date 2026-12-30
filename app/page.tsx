import Image from 'next/image';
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
const body = 'mt-4 text-base leading-7 text-[#38534b]';
const cta = 'inline-flex min-h-12 items-center justify-center gap-4 rounded-full bg-[#ffce84] px-6 py-3 font-bold text-green-dark hover:bg-[#ffdfab]';

export default function WelcomePage() {
  return <PublicShell>
    <StructuredData path="/"/>
    <section className="bg-green-dark text-white">
      <div className={container + ' grid items-center gap-9 py-12 sm:py-16 lg:grid-cols-2 lg:py-24'}>
        <div>
          <p className="mb-5 text-sm font-medium text-[#b8e6be]">Tell us your goal · Get matched · Track deadlines</p>
          <h1 className="text-balance font-display text-[clamp(2.4rem,5vw,4.5rem)] font-bold leading-[1.05] tracking-[-.045em]">Find international MSc programs <span className="text-[#b8e6be]">that fit your goals.</span></h1>
          <p className="mt-6 max-w-lg text-lg leading-7 text-green-soft">GradReach helps you compare programs, professors and funding by country. Check the original sources before you apply.</p>
          <div className="mt-8 flex flex-wrap items-center gap-5">
            <Link className={cta} href="/signup">Create free account <span aria-hidden="true">→</span></Link>
            <Link className="py-3 font-semibold underline" href="/login">Sign in</Link>
          </div>
        </div>
        <Image src="/gradreach.png" alt="GradReach university illustration" width={1200} height={630}
          priority sizes="(min-width: 1152px) 518px, (min-width: 1024px) 46vw, 94vw" className="h-auto w-full rounded-3xl"/>
      </div>
    </section>

    <section className={container + ' grid gap-4 py-14 md:grid-cols-3 md:py-20'}>
      <h2 className={heading}>What is GradReach?</h2>
      <p className="text-lg leading-8 text-ink md:col-span-2">GradReach is a research and planning tool for international MSc applicants. It brings university programs, potential supervisors and scholarship opportunities into one workspace. You can compare entry requirements with your academic profile, check dated sources and build a shortlist with a checklist for each application.</p>
    </section>

    <section id="features" className="bg-white">
      <div className={container + ' py-14 sm:py-20'}>
        <h2 className={heading}>Features for your MSc search</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {features.map(([name, text]) => <div key={name} className="rounded-2xl border border-line bg-paper p-6 sm:p-8">
            <h3 className="font-display text-xl font-bold">{name}</h3>
            <p className={body}>{text}</p>
          </div>)}
        </div>
      </div>
    </section>

    <section id="how-it-works" className={container + ' py-14 sm:py-20'}>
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
            <li>Save the country and your interests in Profile. In Find matches, choose the country and start a bounded search of official program and funding sites.</li>
            <li>For professors, choose allowlist, open-web or hybrid in Discovery. Allowlist checks reviewed hosts. Open-web searches more broadly. Hybrid combines both where available.</li>
            <li>Review the leads. Check the original university profile to confirm the professor’s identity and research.</li>
            <li>Open Programs for application instructions when available. Full guidance is still in development. Check the university site for missing details.</li>
          </ol>
        </section>
        <div className="space-y-10">
          <section>
            <h2 className={heading}>How does GradReach verify official sources?</h2>
            <p className={body}>GradReach checks official program pages against an exact-host allowlist. Each supported fact keeps its source URL and the date checked. Open the page to review the evidence before accepting it. Professor leads from unverified hosts go to human review and cannot be drafted or approved.</p>
          </section>
          <section>
            <h2 className={heading}>Security</h2>
            <p className={body}>A six-digit code verifies your email. Five failed sign-in attempts trigger a temporary lockout. You can reset your password with a one-time email code. Signing out or resetting your password revokes existing sessions. Each account has its own separate workspace.</p>
          </section>
        </div>
      </div>
    </div>

    <section id="faq" className={container + ' grid items-start gap-8 py-14 sm:py-20 md:grid-cols-3'}>
      <h2 className={heading}>Frequently asked questions</h2>
      <div className="divide-y divide-line md:col-span-2">
        {faq.map(([question, answer]) => <div key={question} className="py-6 first:pt-0 last:pb-0">
          <h3 className="text-lg font-bold">{question}</h3>
          <p className="mt-2 text-base leading-7 text-[#38534b]">{answer}</p>
        </div>)}
      </div>
    </section>

    <section className="bg-green-dark px-5 py-14 text-center text-white">
      <h2 className={heading}>Start your MSc shortlist</h2>
      <Link className={cta + ' mt-6'} href="/signup">Create free account <span aria-hidden="true">→</span></Link>
    </section>
  </PublicShell>;
}
