import { currentSubscription } from '../../../../src/web/subscription.ts';
import { subscriptionConfig } from '../../../../src/infrastructure/test-subscription.ts';
import { checkoutAction, verifyAction } from '../../../../src/web/subscription-actions.ts';
import { ResearchHeading } from '../../../../src/web/research-heading.tsx';
import { ui } from '../../../../src/web/ui-classes.ts';

export const metadata = { title: 'My plan' };
export default async function PlanPage({ searchParams }: { searchParams: Promise<{state?: string}> }) {
  const config = subscriptionConfig(process.env);
  const { state } = await searchParams;
  const status = config && await (await currentSubscription()).status();
  return <main className="mx-auto max-w-3xl">
    <ResearchHeading title="My plan" description="Your existing discovery, checklists and application tracking stay available on Free." action="My usage" href="/profile/usage"/>
    <section className={ui.panel}>
      <p className={ui.eyebrow}>{status?.activeUntil ? 'Plus · Test access' : 'Free'}</p>
      <h2 className={ui.sectionTitle}>Take your application dates with you</h2>
      <p>Plus adds a calendar file for your active application targets. It leaves out your private notes.</p>
      {!config ? <p className={ui.note}>Checkout is disabled. Your free features are unchanged.</p> : <>
        <p className="my-4 font-semibold">Paystack test mode · {(config.amount / 100).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })} for 30 days</p>
        <p className={ui.note}>Use test payment details only. No real payments or automatic renewals. Search limits stay the same.</p>
        {state === 'unavailable' && <p role="alert">Could not start checkout. Reload to check for a pending payment.</p>}
        {state === 'unconfirmed' && <p role="alert">Payment could not be confirmed. Complete the test checkout and check again.</p>}
        {status?.activeUntil ? <>
          <p className="my-4">Test access expires {status.activeUntil.toUTCString()}. Import the downloaded file into your calendar.</p>
          <a className={ui.primaryButton} href="/api/application-calendar" download>Download calendar</a>
        </> : status?.pending ?
          <form className="mt-4" action={verifyAction}><p>Check the payment after returning from Paystack. Abandoned checkouts expire after 30 minutes.</p><button className={ui.primaryButton}>Verify test payment</button></form> :
          <form className="mt-4" action={checkoutAction}><input type="hidden" name="amount" value={config.amount}/><button className={ui.primaryButton}>Start test checkout</button></form>}
      </>}
    </section>
  </main>;
}
