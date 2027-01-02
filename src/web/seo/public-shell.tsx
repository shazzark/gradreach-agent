import Link from 'next/link';
import type { ReactNode } from 'react';

export const contactUrl = 'https://github.com/shazzark/gradreach-agent';
export const container = 'mx-auto w-full max-w-6xl px-5 sm:px-10';

export function PublicShell({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen flex-col bg-paper text-green-dark">
    <a className="sr-only focus:not-sr-only focus:z-50 focus:bg-white focus:p-3" href="#main">Skip to content</a>
    <header className="sticky top-0 z-30 border-b border-line bg-paper">
      <div className={container + ' flex flex-wrap items-center justify-between gap-2 py-3'}>
      <Link href="/" className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-tight">
        <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-green text-white">G</span>GradReach
      </Link>
      <nav aria-label="Main" className="order-last flex w-full flex-wrap gap-x-4 text-sm font-medium md:order-none md:w-auto">
        <Link className="py-2 hover:underline" href="/#features">Features</Link>
        <Link className="py-2 hover:underline" href="/#how-it-works">How it works</Link>
        <Link className="py-2 hover:underline" href="/#faq">FAQ</Link>
      </nav>
      <Link className="rounded-full bg-green px-5 py-3 text-sm font-semibold text-white hover:bg-green-dark" href="/sign-in">Sign in</Link>
      </div>
    </header>
    <main className="grow" id="main">{children}</main>
    <footer className={container + ' flex flex-wrap items-center justify-between gap-4 py-8 text-sm'}>
      <Link className="font-bold" href="/">GradReach</Link>
      <nav aria-label="Footer" className="flex flex-wrap gap-5 underline">
        <Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link>
        <a href={contactUrl} aria-label="Contact the project on GitHub">Contact</a>
      </nav>
    </footer>
  </div>;
}

export function Policy({ title, children }: { title: string; children: ReactNode }) {
  return <PublicShell>
    <article className="mx-auto my-10 max-w-3xl rounded-[2rem] border border-line bg-white px-5 py-10 text-base leading-7 text-ink sm:px-10 [&_a]:text-green [&_a]:underline [&_h2]:mb-2 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-green-dark">
      <nav aria-label="Breadcrumb" className="text-sm"><Link href="/">Home</Link> / <span aria-current="page">{title}</span></nav>
      <h1 className="my-6 font-display text-4xl font-bold tracking-tight text-green-dark">{title}</h1>
      {children}
    </article>
  </PublicShell>;
}
