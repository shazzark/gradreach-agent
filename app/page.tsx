import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: { absolute: 'GradReach | Find your path to graduate research' },
  description: 'Explore MSc programs, professors, and funding routes with evidence from official sources.',
};

const features = [
  ['01', 'Search by country', 'Explore MSc programs and research opportunities across the countries you care about.'],
  ['02', 'Find your people', 'Build a directory of professors and review their research before reaching out.'],
  ['03', 'Keep the source', 'Save official links and dates checked alongside the evidence you use to decide.'],
  ['04', 'Understand how to apply', 'Organize admissions requirements, deadlines, and application details in one place.'],
  ['05', 'Explore funding', 'Consider scholarships and lower-tuition routes alongside your program research.'],
  ['06', 'Reach out thoughtfully', 'Prepare personalized emails for review and plan up to five outreach attempts a day.'],
  ['07', 'Track the conversation', 'Keep replies and follow-ups connected to the people and programs you are researching.'],
];

const steps = [
  ['Set your direction', 'Choose your countries, research interests, and funding preferences.'],
  ['Discover possibilities', 'Search for programs and professors, then inspect the sources behind each result.'],
  ['Review the evidence', 'Compare requirements and funding. Leave anything unconfirmed open for review.'],
  ['Make your next move', 'Prepare outreach, approve your drafts, and keep track of replies.'],
];

const questions = [
  ['Where does the information come from?', 'GradReach helps you collect links and dated evidence from official university and funding sources. Review each source before relying on it.'],
  ['Will GradReach send emails automatically?', 'Account workspaces can prepare and review outreach. Connecting an email account and automated delivery are not yet available.'],
  ['Can I research more than one country?', 'Yes. Set your target countries and research interests, then search the places that match your plans.'],
  ['What happens when a detail cannot be verified?', 'It stays unclear until you have evidence to review. GradReach does not assume admission, funding, or eligibility.'],
];

const navLink = 'text-sm font-semibold text-[#43584f] no-underline transition-colors hover:text-[#0f644c]';
const container = 'mx-auto w-full max-w-[1240px] px-5 sm:px-8 lg:px-10';
const primary = 'inline-flex min-h-12 items-center justify-center rounded-full bg-[#125f49] px-6 py-3 text-sm font-bold text-white no-underline shadow-[0_8px_22px_rgba(18,95,73,0.18)] transition hover:bg-[#0c4938]';
const secondary = 'inline-flex min-h-12 items-center justify-center rounded-full border border-[#c5d3c8] bg-white px-6 py-3 text-sm font-bold text-[#24443a] no-underline transition hover:border-[#125f49]';

export default function WelcomePage() {
  return <main className="overflow-hidden bg-[#fafbf8] text-[#183329]">
    <header className="border-b border-[#e3ebe3] bg-[#fafbf8]">
      <div className={`${container} flex min-h-20 flex-wrap items-center justify-between gap-x-5 gap-y-3 py-4`}>
        <Link href="/" className="font-display text-[23px] font-extrabold tracking-[-0.06em] text-[#153c30] no-underline">gradreach<span className="text-[#d39a45]">.</span></Link>
        <nav aria-label="Main navigation" className="order-3 flex w-full flex-wrap gap-x-6 gap-y-2 sm:order-none sm:w-auto lg:gap-x-8">
          <a className={navLink} href="#features">Features</a><a className={navLink} href="#how-it-works">How it works</a><a className={navLink} href="#security">Security</a><a className={navLink} href="#faq">FAQ</a>
        </nav>
        <div className="flex items-center gap-4"><Link className={navLink} href="/login">Sign in</Link><Link className="rounded-full bg-[#183d30] px-4 py-2.5 text-sm font-bold text-white no-underline hover:bg-[#125f49]" href="/signup">Get started</Link></div>
      </div>
    </header>

    <section className={`${container} grid items-center gap-12 pb-20 pt-16 sm:pb-24 sm:pt-24 lg:grid-cols-[1.05fr_.95fr] lg:gap-20 lg:pb-32 lg:pt-28`}>
      <div>
        <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#d4e4d7] bg-[#edf5ed] px-3 py-1.5 text-xs font-bold tracking-wide text-[#286c50]"><span aria-hidden="true" className="size-2 rounded-full bg-[#78a978]"/> A more thoughtful way to apply</p>
        <h1 className="m-0 max-w-[690px] font-display text-[clamp(2.9rem,6.2vw,5.5rem)] font-bold leading-[1.04] tracking-[-0.065em]">Your next research opportunity <span className="text-[#197454]">starts here.</span></h1>
        <p className="mb-0 mt-6 max-w-xl text-base leading-8 text-[#586c61] sm:text-lg">Find MSc programs, professors, and funding around the world. Keep the evidence close, so you can move forward with clarity.</p>
        <div className="mt-8 flex flex-wrap gap-3"><Link className={primary} href="/signup">Create free account <span aria-hidden="true" className="ml-3">↗</span></Link><Link className={secondary} href="/login">Sign in</Link></div>
        <p className="mb-0 mt-5 text-xs font-medium text-[#788b7e]">Official sources · Human-reviewed decisions · Thoughtful outreach</p>
      </div>
      <div className="relative mx-auto w-full max-w-[510px]" aria-label="An overview of the GradReach research workflow">
        <div aria-hidden="true" className="absolute -left-16 top-4 size-56 rounded-full bg-[#d9ead9] blur-3xl"/><div aria-hidden="true" className="absolute -bottom-12 -right-10 size-52 rounded-full bg-[#f4e7ca] blur-3xl"/>
        <div className="relative rounded-[28px] border border-[#d9e5da] bg-white p-5 shadow-[0_24px_70px_rgba(26,70,47,0.12)] sm:p-7">
          <div className="flex items-center justify-between border-b border-[#edf1ec] pb-5"><div><p className="m-0 text-[10px] font-bold uppercase tracking-[.17em] text-[#8ca095]">Your research workspace</p><p className="mb-0 mt-1 font-display text-lg font-bold">A clearer view of your options</p></div><span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-[#eaf4ea] text-lg text-[#1d7655]">✳</span></div>
          <div className="mt-5 rounded-2xl border border-[#e4ebe2] bg-[#f8faf6] p-5"><div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-[.12em] text-[#6d8274]">Your search</span><span className="rounded-full bg-[#e2f1e4] px-2.5 py-1 text-[10px] font-bold text-[#246b4c]">Country by country</span></div><p className="mb-0 mt-4 font-display text-xl font-bold tracking-tight">Programs, people, possibilities.</p><p className="mb-0 mt-2 text-sm leading-6 text-[#718377]">Bring your interests and let the evidence guide the next step.</p></div>
          <div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-2xl border border-[#edf1eb] p-4"><span className="text-xl text-[#277856]" aria-hidden="true">↗</span><p className="mb-0 mt-3 text-sm font-bold">Find a match</p><p className="mb-0 mt-1 text-xs text-[#849287]">Program & research fit</p></div><div className="rounded-2xl border border-[#edf1eb] p-4"><span className="text-xl text-[#bc8c43]" aria-hidden="true">✓</span><p className="mb-0 mt-3 text-sm font-bold">Review sources</p><p className="mb-0 mt-1 text-xs text-[#849287]">Links & dates together</p></div></div>
        </div>
      </div>
    </section>

    <section className="border-y border-[#dce8db] bg-[#eaf3e9]"><div className={`${container} grid gap-6 py-12 md:grid-cols-2 md:items-center md:gap-16 md:py-16`}><div><p className="text-xs font-bold uppercase tracking-[.17em] text-[#4b8863]">A better starting point</p><h2 className="mb-0 mt-3 max-w-lg font-display text-3xl font-bold leading-tight tracking-[-.04em] sm:text-4xl">Less time lost in tabs. More time finding your direction.</h2></div><p className="m-0 max-w-xl text-base leading-8 text-[#536e5d]">Finding the right graduate opportunity can mean navigating scattered pages, changing deadlines, and unclear funding. GradReach brings your research together and keeps the sources behind every decision within reach.</p></div></section>

    <section id="features" className={`${container} scroll-mt-8 py-20 sm:py-28`}><div className="max-w-2xl"><p className="text-xs font-bold uppercase tracking-[.17em] text-[#568565]">Built for your journey</p><h2 className="mb-0 mt-3 font-display text-4xl font-bold tracking-[-.045em] sm:text-5xl">Everything you need to research with purpose.</h2><p className="mb-0 mt-5 text-base leading-7 text-[#728376]">From your first search to your next conversation, keep your work organized around the opportunities that matter.</p></div><div className="mt-12 grid gap-px overflow-hidden rounded-3xl border border-[#e3ebe1] bg-[#e3ebe1] sm:grid-cols-2 lg:grid-cols-4">{features.map(([number, title, text]) => <article key={title} className="min-h-[205px] bg-white p-6 sm:p-7"><span className="font-mono text-xs font-bold text-[#8eb19a]">{number}</span><h3 className="mb-2 mt-7 font-display text-lg font-bold tracking-tight">{title}</h3><p className="m-0 text-sm leading-6 text-[#738377]">{text}</p></article>)}</div></section>

    <section id="how-it-works" className="scroll-mt-8 bg-[#173f31] text-white"><div className={`${container} py-20 sm:py-24`}><p className="text-xs font-bold uppercase tracking-[.17em] text-[#a9d0ad]">How it works</p><h2 className="mb-0 mt-3 max-w-xl font-display text-4xl font-bold tracking-[-.045em] sm:text-5xl">A little structure goes a long way.</h2><div className="mt-12 grid gap-7 sm:grid-cols-2 lg:grid-cols-4">{steps.map(([title, text], index) => <article className="border-t border-white/25 pt-5" key={title}><span className="font-mono text-xs text-[#b7d9b9]">0{index + 1}</span><h3 className="mb-2 mt-5 font-display text-lg font-bold">{title}</h3><p className="m-0 text-sm leading-6 text-[#c0d4c4]">{text}</p></article>)}</div></div></section>

    <section id="security" className={`${container} grid scroll-mt-8 gap-10 py-20 sm:py-28 lg:grid-cols-2 lg:gap-20`}><div><p className="text-xs font-bold uppercase tracking-[.17em] text-[#568565]">Trust and security</p><h2 className="mb-0 mt-3 max-w-xl font-display text-4xl font-bold tracking-[-.045em] sm:text-5xl">Your research deserves a careful foundation.</h2><p className="mb-0 mt-5 max-w-lg text-base leading-8 text-[#718477]">Make decisions with context, protect your account, and stay in control of your outreach.</p></div><div className="grid gap-3">{[['Evidence you can revisit', 'Source links and dates help you verify the details that matter.'], ['Account protection', 'Email verification and rate-limited sign-ins help protect access to your account.'], ['You stay in control', 'Review your evidence and approve outreach before any message is sent.']].map(([title, text]) => <div className="flex gap-4 rounded-2xl border border-[#e0e9df] bg-white p-5" key={title}><span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#eaf4e9] font-bold text-[#287650]" aria-hidden="true">✓</span><div><h3 className="m-0 font-display text-base font-bold">{title}</h3><p className="mb-0 mt-1 text-sm leading-6 text-[#718477]">{text}</p></div></div>)}</div></section>

    <section id="faq" className="scroll-mt-8 border-t border-[#e2eae1] bg-white"><div className={`${container} grid gap-8 py-20 lg:grid-cols-[.7fr_1.3fr] lg:gap-20`}><div><p className="text-xs font-bold uppercase tracking-[.17em] text-[#568565]">FAQ</p><h2 className="mb-0 mt-3 font-display text-4xl font-bold tracking-[-.045em]">A few good questions.</h2></div><div>{questions.map(([question, answer]) => <details className="group border-b border-[#e5ece4] py-5" key={question}><summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-base font-bold marker:content-none">{question}<span className="text-xl font-normal text-[#58836a] group-open:rotate-45" aria-hidden="true">+</span></summary><p className="mb-0 mt-4 max-w-2xl text-sm leading-7 text-[#728376]">{answer}</p></details>)}</div></div></section>

    <section className={`${container} py-16 sm:py-20`}><div className="flex flex-wrap items-center justify-between gap-6 rounded-[28px] bg-[#eaf3e9] p-8 sm:p-12"><div><p className="m-0 text-xs font-bold uppercase tracking-[.17em] text-[#568565]">Your next chapter</p><h2 className="mb-0 mt-3 font-display text-3xl font-bold tracking-[-.04em] sm:text-4xl">Ready to find your way forward?</h2></div><Link className={primary} href="/signup">Create free account <span aria-hidden="true" className="ml-3">↗</span></Link></div></section>
    <footer className="border-t border-[#e3ebe3]"><div className={`${container} flex flex-wrap items-center justify-between gap-4 py-7`}><Link href="/" className="font-display text-xl font-extrabold tracking-[-.06em] text-[#153c30] no-underline">gradreach<span className="text-[#d39a45]">.</span></Link><p className="m-0 text-xs text-[#87978b]">Research carefully. Reach out thoughtfully.</p><div className="flex gap-5"><a className={navLink} href="#features">Features</a><a className={navLink} href="#faq">FAQ</a><Link className={navLink} href="/login">Sign in</Link></div></div></footer>
  </main>;
}
