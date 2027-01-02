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

export function GoogleButton({ failed }: { failed: boolean }) {
  if (!googleConfigured()) return null;
  return <form className="mb-5 grid gap-3" action={startGoogle}>
    {failed && <p className={ui.warning} role="alert">Google sign-in did not finish. Try again or sign in with your password and link Google from Profile.</p>}
    <button className={ui.secondaryButton}>Continue with Google</button>
    <span className="text-center text-sm text-muted">or use your email</span>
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
