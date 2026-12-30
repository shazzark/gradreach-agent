export { auth as proxy } from './auth.ts';

// Keep shared public responses independent of session cookies. Match complete
// public filenames and pages so nested or similarly named paths remain guarded.
export const config = {
  matcher: ['/((?!$|privacy$|terms$|_next/static/|_next/image$|favicon[.]ico$|robots[.]txt$|sitemap[.]xml$|llms[.]txt$|gradreach[.]png$|api/health$).*)'],
};
