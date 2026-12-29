export { auth as proxy } from './auth.ts';

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|api/health$).*)'],
};
