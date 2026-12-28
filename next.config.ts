import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_SERVER } from 'next/constants.js';
import { checkAuthStartup } from './src/web/auth-startup.ts';

const config: NextConfig = {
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
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
      ],
    }];
  },
};

export default function nextConfig(phase: string): NextConfig {
  // Next has loaded its environment files before evaluating the server phase.
  if (phase === PHASE_DEVELOPMENT_SERVER || phase === PHASE_PRODUCTION_SERVER) {
    checkAuthStartup(phase === PHASE_DEVELOPMENT_SERVER);
  }
  return config;
}
