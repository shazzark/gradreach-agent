import { NextResponse, type NextRequest } from 'next/server';
import { auth } from './auth.ts';
import { isDevAuthBypassEnabled } from './src/web/owner-access.ts';

// Auth.js handles a direct NextRequest in its proxy entry point, but omits
// that overload from its types. Wrapping auth with a callback changes redirects.
const authenticate = auth as unknown as (request: NextRequest) => Promise<Response>;

export function proxy(request: NextRequest) {
  if (isDevAuthBypassEnabled()) return NextResponse.next();
  return authenticate(request);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt).*)'],
};
