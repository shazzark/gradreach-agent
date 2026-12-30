import Link from 'next/link';
import type { ReactNode } from 'react';
import { ui } from './ui-classes.ts';

type HeadingProps = {
  title: string;
  description: ReactNode;
  action: string;
  href: string;
};

/** Keep the way back and the next useful destination visible on research pages. */
export function ResearchHeading({ title, description, action, href }: HeadingProps) {
  return <header className="mb-7 border-b border-line pb-7 pt-7 sm:pt-10">
    <Link href="/workspace" className="inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-green hover:underline">
      <span aria-hidden="true">←</span> Match feed
    </Link>
    <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-2xl">
        <h1 className="mb-3 break-words font-display text-3xl font-bold leading-tight tracking-tight text-ink sm:text-5xl">{title}</h1>
        <p className={ui.pageDescription}>{description}</p>
      </div>
      <Link href={href} className={ui.secondaryButton}>{action} <span aria-hidden="true">→</span></Link>
    </div>
  </header>;
}
