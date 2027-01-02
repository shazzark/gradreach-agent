import type { NextConfig } from 'next';

const config: NextConfig = {
  compress: true,
  images: { formats: ['image/avif', 'image/webp'] },
  poweredByHeader: false,
  turbopack: { root: process.cwd() },
  // Private local reports and tokens must stay outside deployable server traces.
  outputFileTracingExcludes: { '/*': ['./private-data/**/*'] },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Cache-Control', value: 'no-store, max-age=0' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
      ],
    }, {
      source: '/:section(inbox|admin|workspace|discovery|leads|confirmed-professors|programs|drafts|outreach|profile|login|sign-in|signup|verify-email|forgot-password|reset-password|recovery|404|api)/:path*',
      headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
    }, ...['/', '/privacy', '/terms', '/robots.txt', '/sitemap.xml', '/llms.txt', '/gradreach.png'].map(source => ({
      source,
      headers: [{ key: 'Cache-Control', value: 'public, max-age=0, s-maxage=3600, stale-while-revalidate=300' }],
    }))];
  },
};

export default config;
