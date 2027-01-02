import { workspaceNavigation } from './workspace-navigation.ts';
import { isRecoveryState } from './recovery.ts';

export const DEFAULT_WORKSPACE_PATH = '/workspace';

export function isPublicWebsitePath(pathname: string): boolean {
  if (pathname.startsWith('/recovery/')) return isRecoveryState(pathname.slice('/recovery/'.length));
  return ['/', '/sw.js', '/api/icon', '/api/paystack/webhook', '/privacy', '/terms', '/robots.txt', '/sitemap.xml', '/llms.txt', '/gradreach.png', '/404', '/login', '/signup', '/verify-email', '/forgot-password', '/reset-password', '/sign-in', '/icon.svg', '/apple-icon', '/manifest.webmanifest'].includes(pathname)
    || pathname === '/api/health' || pathname === '/api/account/login' || pathname === '/api/auth' || pathname.startsWith('/api/auth/');
}

// Auth.js supplies an absolute callback URL. Only known workspace routes on
// the current browser origin can be used after sign-in.
export function safeWorkspaceReturnPath(value: unknown, origin?: string): string {
  if (typeof value !== 'string' || value.startsWith('//') || /[\\\u0000-\u001f]/.test(value) ||
      value.length > 2048 || (!value.startsWith('/') && !origin)) return DEFAULT_WORKSPACE_PATH;
  try {
    const base = origin ?? 'https://gradreach.invalid';
    const url = new URL(value, base);
    if (url.origin !== base || url.username || url.password || !workspaceNavigation.some(
      ({ href }) => url.pathname === href || url.pathname.startsWith(href + '/'),
    )) return DEFAULT_WORKSPACE_PATH;
    return url.pathname + url.search;
  } catch {
    return DEFAULT_WORKSPACE_PATH;
  }
}

export function accountDestination(path: '/verify-email' | '/login', destination: string): string {
  const safe = safeWorkspaceReturnPath(destination);
  return safe === DEFAULT_WORKSPACE_PATH ? path : path + '?callbackUrl=' + encodeURIComponent(safe);
}
