import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth, signIn } from '../../auth.ts';
import { accountRequestContext, withAccountAuth } from './account-service.ts';
import { googleConfigured, googleLinkCookie } from './google-config.ts';
import { ui } from './ui-classes.ts';

async function startGoogle() {
  'use server';
  if (!googleConfigured()) redirect('/login?error=disabled');
  (await cookies()).delete(googleLinkCookie);
  await signIn('google', { redirectTo: '/workspace' });
}

export function GoogleNotice({ error }: { error: string | undefined }) {
  if (!error) return null;
  if (error === 'link_required') return <p role="alert" className={ui.warning + ' mb-4'}>
    To connect Google, sign in with your GradReach password. In Profile, choose <strong>Link Google account</strong> and select the same Google address.
  </p>;
  const message = error === 'Configuration' || error === 'disabled'
    ? 'Google sign-in is unavailable. Try again later or use your email and password.'
    : 'Google sign-in did not finish. If you already have a password, sign in first and link Google from Profile.';
  return <p role="alert" className={ui.warning + ' mb-4'}>{message}</p>;
}

export function GoogleButton({ signup = false }: { signup?: boolean }) {
  if (!googleConfigured()) return null;
  const label = signup ? 'Sign up with Google' : 'Sign in with Google';
  return <form className="mt-4 grid justify-items-center gap-3" action={startGoogle}>
    <div className="flex w-full items-center gap-3 text-xs text-muted" aria-hidden="true">
      <span className="grow border-t border-line"/>or<span className="grow border-t border-line"/>
    </div>
    <button type="submit" aria-label={label} title={label}
      className="grid size-12 place-items-center rounded-full border border-[#747775] bg-[#ffffff] shadow-sm transition hover:shadow-md">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.76h3.57c2.09-1.93 3.28-4.77 3.28-8.08Z"/>
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.67l-3.57-2.76c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"/>
        <path fill="#FBBC05" d="M5.84 14.1a6.66 6.66 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88Z"/>
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.54 10.54 0 0 0 12 1a11 11 0 0 0-9.82 6.06L5.84 9.9C6.71 7.3 9.14 5.38 12 5.38Z"/>
      </svg>
    </button>
  </form>;
}

async function changeGoogle(form: FormData) {
  'use server';
  const session = await auth();
  if (!session?.user?.id || !googleConfigured()) redirect('/login');
  const { id, email, tokenVersion } = session.user;
  const unlink = form.get('method') === 'unlink';
  let ticket;
  try {
    ticket = await withAccountAuth(accountRequestContext(await headers()), async service => {
      const proof = await service.login({ email, password: form.get('password') });
      if (proof.id !== id || proof.tokenVersion !== tokenVersion) throw new Error();
      if (unlink) return service.unlinkGoogle(id, tokenVersion);
      return service.beginGoogleLink(id, tokenVersion);
    });
  } catch {
    redirect('/profile?state=google-error#google');
  }
  if (!ticket) redirect('/login');
  (await cookies()).set(googleLinkCookie, ticket, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production' || process.env.AUTH_URL?.startsWith('https://') === true,
    path: '/', sameSite: 'lax', maxAge: 300,
  });
  await signIn('google', { redirectTo: '/profile#google' });
}

export async function GoogleSettings({ failed }: { failed: boolean }) {
  if (!googleConfigured()) return null;
  const session = await auth();
  if (!session?.user?.id) return null;
  const { id, tokenVersion } = session.user;
  const status = await withAccountAuth(accountRequestContext(await headers()), service => service.googleStatus(id, tokenVersion));
  return <section id="google" className={ui.panel + ' mt-6 scroll-mt-32'}>
    <h2 className={ui.sectionTitle}>Google sign-in {status.linked ? '· Connected' : ''}</h2>
    {failed && <p role="alert" className={ui.warning}>Could not update sign-in. Check your password and try again.</p>}
    {status.hasPassword ? <form className="grid max-w-md gap-3" action={changeGoogle}>
      <p>{status.linked ? 'Unlinking signs you out on all devices. You can still sign in with your password.'
        : 'Confirm your password, then select the Google account with the same email within five minutes.'}</p>
      <label className={ui.formLabel}>Current password
        <input className={ui.input} type="password" name="password" autoComplete="current-password" required maxLength={72}/>
      </label>
      <button className={ui.secondaryButton} name="method" value={status.linked ? 'unlink' : 'link'}>
        {status.linked ? 'Unlink Google and sign out' : 'Link Google account'}
      </button>
    </form> : <p>Google is your only sign-in method. <a href="/forgot-password" className="underline">Set a password</a> before unlinking it.</p>}
  </section>;
}
