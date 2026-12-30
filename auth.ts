import { NextResponse } from 'next/server';
import { workspaceNavigation } from './src/web/workspace-navigation.ts';
import NextAuth from 'next-auth';
import { withAccountAuth } from './src/web/account-service.ts';
import { isPublicWebsitePath } from './src/web/owner-access.ts';

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...(process.env.AUTH_SECRET ? { secret: process.env.AUTH_SECRET } : {}),
  trustHost: process.env.AUTH_TRUST_HOST === 'true',
  useSecureCookies: process.env.NODE_ENV === 'production' ||
    (process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? '').startsWith('https://'),
  session: { strategy: 'jwt', maxAge: 8 * 60 * 60 },
  pages: { signIn: '/login' },
  providers: [],
  callbacks: {
    async jwt({ token }) {
      if (typeof token.accountId !== 'string' || typeof token.tokenVersion !== 'number') return null;
      try {
        const current = await withAccountAuth({ ip: 'session', userAgent: 'session' }, (service) =>
          service.session(token.accountId as string, token.tokenVersion as number));
        if (!current) return null;
        token.name = current.name;
        token.email = current.email;
        token.role = current.role;
        return token;
      } catch {
        return null;
      }
    },
    async session({ session, token }) {
      if (!session.user || typeof token.accountId !== 'string' || typeof token.tokenVersion !== 'number') return session;
      session.user.id = token.accountId;
      session.user.tokenVersion = token.tokenVersion;
      session.user.role = token.role === 'admin' ? 'admin' : 'user';
      return session;
    },
    authorized({ auth: session, request }) {
      if (isPublicWebsitePath(request.nextUrl.pathname)) return true;
      if (session?.user?.id) return true;
      if (request.nextUrl.pathname.startsWith('/api/')) return Response.json({ error: 'unauthorized' }, { status: 401 });
      // Serve only the static missing-page destination for unrecognized anonymous GETs.
      const path = request.nextUrl.pathname;
      if (request.method === 'GET' && !workspaceNavigation.some(({ href }) => path === href || path.startsWith(href + '/'))) {
        const missing = request.nextUrl.clone();
        missing.pathname = '/404';
        missing.search = '';
        return NextResponse.rewrite(missing);
      }
      if (request.method === 'GET' && (request.cookies.has('authjs.session-token') ||
          request.cookies.has('__Secure-authjs.session-token'))) {
        return NextResponse.redirect(new URL('/recovery/session-expired', request.url));
      }
      return false;
    },
  },
});
