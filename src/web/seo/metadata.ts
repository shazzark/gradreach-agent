import type { Metadata } from 'next';
import { connection } from 'next/server';
import { pages, siteUrl, type PublicPath } from './site.ts';

export async function publicMetadata(path: PublicPath): Promise<Metadata> {
  await connection();
  const { title, description } = pages[path];
  const url = new URL(path, siteUrl());
  const image = { url: new URL('/gradreach.png', url), width: 1200, height: 630, alt: 'GradReach' };
  return {
    title, description, alternates: { canonical: url }, robots: { index: true, follow: true },
    openGraph: { type: 'website', siteName: 'GradReach', url, title, description, images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}
