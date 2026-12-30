import type { MetadataRoute } from 'next';
import { publicPaths, siteUrl } from '../src/web/seo/site.ts';

export const dynamic = 'force-dynamic';

export default function sitemap(): MetadataRoute.Sitemap {
  return publicPaths.map(path => ({
    url: new URL(path, siteUrl()).href,
    lastModified: '2026-12-30',
    changeFrequency: path === '/' ? 'monthly' : 'yearly',
    priority: path === '/' ? 1 : 0.3,
  }));
}
