import Link from 'next/link';
import type { ReactNode } from 'react';
import { ui } from './ui-classes.ts';

type HeadingProps = {
  title: string;
  description: ReactNode;
  action: string;
  href: string;
};

export function ResearchHeading({ title, description, action, href }: HeadingProps) {
  return <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-5 sm:pt-8">
    <div className="min-w-0 flex-1 basis-96">
      <Link href="/workspace" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted hover:text-green">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="m10 5-7 7 7 7M3 12h18"/>
        </svg>Match feed
      </Link>
      <h1 className="mb-2 break-words font-display text-3xl font-semibold leading-tight tracking-[-.04em] text-ink sm:text-4xl">{title}</h1>
      <p className={ui.pageDescription}>{description}</p>
    </div>
    <Link href={href} className="inline-flex min-h-11 items-center gap-3 rounded-full bg-green-soft py-2 pl-5 pr-3 text-sm font-semibold text-green-dark hover:underline">
      {action}<span className="grid size-7 place-items-center rounded-full bg-white" aria-hidden="true">→</span>
    </Link>
  </header>;
}
