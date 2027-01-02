import type { DefaultSession } from 'next-auth';
import 'next-auth';
import 'next-auth/jwt';

declare module 'next-auth' {
  interface User { tokenVersion?: number }
  interface Session {
    user: { loginNonce?: string; id: string; tokenVersion: number; role: 'user' | 'admin' } & DefaultSession['user'];
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    accountId?: string;
    loginNonce?: string;
    tokenVersion?: number;
    role?: 'user' | 'admin';
  }
}
