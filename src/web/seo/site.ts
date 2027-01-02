export const pages = {
  '/': {
    title: 'Find international MSc programs, professors and funding',
    description: 'Find international MSc programs by country with GradReach. Discover professors and funding routes, and verify application facts against dated official sources.',
  },
  '/privacy': {
    title: 'Privacy',
    description: 'Learn how GradReach stores your account, profile and research, which services process requests, and how to ask about your data.',
  },
  '/terms': {
    title: 'Terms of use',
    description: 'Read the terms for using GradReach to research graduate programs, check evidence and plan applications.',
  },
} as const;
export type PublicPath = keyof typeof pages;
export const publicPaths = Object.keys(pages) as PublicPath[];
export const privateRoots = [
  '/inbox', '/admin', '/workspace', '/discovery', '/leads', '/confirmed-professors', '/programs', '/drafts', '/outreach', '/profile',
  '/login', '/sign-in', '/signup', '/verify-email', '/forgot-password', '/reset-password', '/recovery', '/404', '/api',
];

// Dynamic lookup keeps the Fly runtime setting out of build-time substitutions.
// Never infer a canonical URL from a visitor's Host header.
export function siteUrl(env: NodeJS.ProcessEnv = process.env): string {
  const origin = env.NEXT_PUBLIC_SITE_URL?.trim() || env.AUTH_URL?.trim() || 'http://localhost:3000';
  const url = new URL(origin);
  if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid public site origin');
  return url.origin;
}
