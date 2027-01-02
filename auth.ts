import { GoogleRejection, googleFailure } from './src/application/account-auth.ts';
import { identifyRequest, webEvent } from './src/infrastructure/monitor-events.ts';
import { NextResponse } from 'next/server';
import { workspaceNavigation } from './src/web/workspace-navigation.ts';
import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import { getToken } from 'next-auth/jwt';
import { cookies, headers } from 'next/headers';
import { authFailureCategory, googleConfigured, googleLinkCookie } from './src/web/google-config.ts';
import { accountRequestContext, withAccountAuth } from './src/web/account-service.ts';
import { isPublicWebsitePath } from './src/web/owner-access.ts';

const secureCookie = process.env.NODE_ENV === 'production' ||
  (process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? '').startsWith('https://');

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...(process.env.AUTH_SECRET ? { secret: process.env.AUTH_SECRET } : {}),
  trustHost: process.env.AUTH_TRUST_HOST === 'true',
  useSecureCookies: secureCookie,
  session: { strategy: 'jwt', maxAge: 8 * 60 * 60 },
  pages: { signIn: '/login', error: '/login' },
  logger: {
    error(error) {
      const reason = authFailureCategory(error);
      console.error('[account] auth_provider_failed category=%s', reason);
      if (reason !== 'AccessDenied') void webEvent({ category: 'auth', action: 'oauth', status: 'failed', reason });
    },
    warn() { console.warn('[account] auth_configuration_warning'); },
    debug() {},
  },
  providers: googleConfigured() ? [Google({
    clientId: process.env.AUTH_GOOGLE_ID!,
    clientSecret: process.env.AUTH_GOOGLE_SECRET!,
    authorization: { params: { scope: 'openid email profile', prompt: 'select_account' } },
    checks: ['state', 'pkce', 'nonce'],
  })] : [],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== 'google' || !googleConfigured() || !process.env.AUTH_SECRET) return false;
      const jar = await cookies();
      const ticket = jar.get(googleLinkCookie)?.value;
      const requestHeaders = new Headers(await headers());
      try {
        let link: { id: string; tokenVersion: number; ticket: string } | undefined;
        if (ticket) {
          jar.delete(googleLinkCookie);
          const current = await getToken({ req: { headers: requestHeaders }, secureCookie, secret: process.env.AUTH_SECRET });
          if (typeof current?.accountId !== 'string' || typeof current.tokenVersion !== 'number') throw new GoogleRejection('google_link_invalid');
          link = { id: current.accountId, tokenVersion: current.tokenVersion, ticket };
        }
        const resolved = await withAccountAuth(accountRequestContext(requestHeaders),
          service => service.google(profile, account.providerAccountId, link));
        // With JWT sessions and no adapter, Auth.js passes this object to jwt.
        user.id = resolved.id;
        user.tokenVersion = resolved.tokenVersion;
        identifyRequest(resolved.id);
        await webEvent({ category: 'auth', action: 'google_signin', status: 'success', userId: resolved.id });
        return true;
      } catch (error) {
        const reason = googleFailure(error);
        console.warn('[account] google_signin_rejected category=%s', reason);
        await webEvent({ category: 'auth', action: 'google_signin', status: 'failed', reason,
          ...(error instanceof GoogleRejection && error.userId ? { userId: error.userId } : {}) });
        if (reason === 'google_link_required') return '/login?error=link_required&callbackUrl=%2Fprofile';
        if (reason === 'google_link_expired') return '/profile?state=google-expired#google';
        return false;
      }
    },
    async jwt({ token, account, user }) {
      if (account?.provider === 'google') {
        if (!user?.id || typeof user.tokenVersion !== 'number') return null;
        token = { loginNonce: crypto.randomUUID(), accountId: user.id, tokenVersion: user.tokenVersion };
      }
      if (typeof token.accountId !== 'string' || typeof token.tokenVersion !== 'number') return null;
      try {
        const current = await withAccountAuth({ ip: 'session', userAgent: 'session' }, (service) =>
          service.session(token.accountId as string, token.tokenVersion as number));
        if (!current) return null;
        identifyRequest(current.id);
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
      if (typeof token.loginNonce === 'string') session.user.loginNonce = token.loginNonce;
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
