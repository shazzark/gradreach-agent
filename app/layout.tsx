import { BrowserPreferences } from '../src/web/appearance.tsx';
import localFont from 'next/font/local';
import { connection } from 'next/server';
import { pages, siteUrl } from '../src/web/seo/site.ts';
import type { Metadata } from 'next';
import { ConnectionNotice } from '../src/web/recovery-panel.tsx';
import './globals.css';

const geist = localFont({
  src: '../node_modules/next/dist/next-devtools/server/font/geist-latin.woff2',
  display: 'swap', variable: '--font-geist', weight: '100 900',
});
export const viewport = { themeColor: '#176c55' };

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: 'GradReach | Find international MSc programs', template: '%s | GradReach' },
    description: pages['/'].description,
    robots: { index: false, follow: false },
    applicationName: 'GradReach',
    manifest: '/manifest.webmanifest',
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={geist.variable}><body><BrowserPreferences/><ConnectionNotice/>{children}</body></html>;
}
