import { isRecoveryState } from './recovery.ts';

export const DEFAULT_WORKSPACE_PATH = '/workspace';

export function isPublicWebsitePath(pathname: string): boolean {
  if (pathname.startsWith('/recovery/')) return isRecoveryState(pathname.slice('/recovery/'.length));
  return ['/', '/404', '/login', '/signup', '/verify-email', '/forgot-password', '/reset-password', '/sign-in', '/icon.svg', '/apple-icon', '/manifest.webmanifest'].includes(pathname)
    || pathname === '/api/health' || pathname === '/api/account/login' || pathname === '/api/auth' || pathname.startsWith('/api/auth/');
}

export function safeWorkspaceReturnPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.length > 2048) return DEFAULT_WORKSPACE_PATH;
  try {
    const url = new URL(value, 'https://gradreach.invalid');
    if (['/login', '/signup', '/sign-in'].includes(url.pathname) || url.pathname.startsWith('/api/auth')) return DEFAULT_WORKSPACE_PATH;
    return url.pathname + url.search;
  } catch {
    return DEFAULT_WORKSPACE_PATH;
  }
}
