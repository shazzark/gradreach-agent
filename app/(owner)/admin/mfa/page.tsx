import { adminChallenge } from '../../../../src/web/admin-access.ts';
import { ui } from '../../../../src/web/ui-classes.ts';
import { Authenticator } from './authenticator.tsx';

export const metadata = { title: 'Administrator verification', robots: { index: false, follow: false } };

export default async function AdminMFA() {
  const { user, factor, enrolled, unlocked } = await adminChallenge();
  return <main className="mx-auto max-w-xl py-8">
    <p className={ui.eyebrow}>Administration · Security</p>
    <h1 className={ui.pageTitle}>Two-step verification</h1>
    <section className={ui.panel}>
      {!user.loginNonce ? <p>Sign out and sign back in to refresh your session before continuing.</p>
        : !factor ? <p role="alert">Set the server’s GRADREACH_ADMIN_MFA_KEY to use an authenticator. If already enrolled, restore the original key.</p>
        : <Authenticator enrolled={enrolled} unlocked={unlocked}/>}
    </section>
    <a className={ui.secondaryButton + ' mt-4'} href={unlocked ? '/admin' : '/workspace'}>{unlocked ? 'Administration' : 'Workspace'}</a>
  </main>;
}
