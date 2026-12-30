import type { MetadataRoute } from 'next';
import { privateRoots, siteUrl } from '../src/web/seo/site.ts';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: privateRoots.map(path => path === '/api' ? '/api/' : path) },
    sitemap: siteUrl() + '/sitemap.xml',
  };
}
