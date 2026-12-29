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
      return false;
    },
  },
});
