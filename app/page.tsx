import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: { absolute: 'GradReach | Find your next MSc program' },
  description: 'Explore MSc programs, professors and funding. Save promising matches and track deadlines.',
};

const steps = [
  ['Tell us your goal', 'Choose a research field, the places you’d study and the funding you need.', 'M4 5h16M4 12h16M4 19h16M8 3v4m9 3v4M9 17v4'],
  ['Get matched', 'Compare opportunities, see why they fit and check the original university or funding source.', 'M20 20l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM7 10l2 2 4-4'],
  ['Track deadlines', 'Save your shortlist, start a checklist and confirm application dates before you submit.', 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M9 15l2 2 4-4'],
] as const;

export default function WelcomePage() {
  return <main className="min-h-screen bg-paper text-green-dark">
    <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-10">
      <Link href="/" className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-tight no-underline">
        <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-green text-white">G</span>
        GradReach
      </Link>
      <Link className="rounded-full border border-green/30 px-5 py-2 text-sm font-semibold no-underline hover:bg-white" href="/login">Sign in</Link>
    </header>
    <section className="relative isolate overflow-hidden bg-green-dark px-5 py-16 text-center text-white sm:py-24">
      <svg viewBox="0 0 1200 440" aria-hidden="true" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 -z-10 size-full" fill="none">
        {[0, 180].map(angle => <g key={angle} transform={`rotate(${angle} 600 220)`}>
          {Array.from({ length: 12 }, (_, i) => <ellipse key={i} cx="30" cy="70" rx={95+i*17} ry={175+i*22} stroke="#8cc6a2" opacity=".22" transform="rotate(-35 30 70)"/>)}
          <circle cy="135" cx="209" r="7" fill="#ffc775"/>
        </g>)}
      </svg>
      <h1 className="mx-auto max-w-3xl text-balance font-display text-[clamp(2.5rem,6vw,5rem)] font-bold leading-[1.06] tracking-[-.055em]">Find an MSc that fits <span className="text-[#b8e6be]">your goals.</span></h1>
      <p className="mx-auto mt-6 max-w-xl text-pretty text-base leading-7 text-green-soft sm:text-lg">Explore programs, professors and funding together. Keep your shortlist and the next deadline in sight.</p>
      <Link className="mt-8 inline-flex min-h-12 items-center gap-4 rounded-full bg-[#ffce84] px-7 py-3 font-bold text-green-dark no-underline hover:bg-[#ffdfab]" href="/signup">Create your account <span aria-hidden="true">→</span></Link>
    </section>
    <ol aria-label="How GradReach works" className="mx-auto grid max-w-6xl gap-8 px-6 py-12 sm:px-10 md:grid-cols-3 md:gap-12 md:py-16">
      {steps.map(([title, text, path], index) => <li key={title}>
        <div className="flex items-center gap-4">
          <svg aria-hidden="true" className="size-11 rounded-xl bg-green-soft p-2.5 text-green" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>
          <span className="grow border-t border-green/20"/>
          <span className="font-mono text-sm text-green">0{index+1}</span>
        </div>
        <h2 className="mt-5 font-display text-xl font-bold tracking-tight">{title}</h2>
        <p className="mt-2 leading-6 text-[#465e55]">{text}</p>
      </li>)}
    </ol>
  </main>;
}
