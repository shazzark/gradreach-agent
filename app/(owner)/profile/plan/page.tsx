import { currentSubscription } from '../../../../src/web/subscription.ts';
import { subscriptionConfig } from '../../../../src/infrastructure/test-subscription.ts';
import { checkoutAction, verifyAction, cancelTestPass } from '../../../../src/web/subscription-actions.ts';
import { ResearchHeading } from '../../../../src/web/research-heading.tsx';
import { ui } from '../../../../src/web/ui-classes.ts';

export const metadata = { title: 'My plan' };
export default async function PlanPage({ searchParams }: { searchParams: Promise<{state?: string}> }) {
  const config = subscriptionConfig(process.env);
  const { state } = await searchParams;
  const status = config && await (await currentSubscription()).status();
  return <main className="mx-auto max-w-3xl">
    <ResearchHeading title="My plan" description="Your existing discovery, checklists and application tracking stay available on Free." action="My usage" href="/profile/usage"/>
    <div className="grid items-start gap-5 md:grid-cols-[13rem_minmax(0,1fr)]">
    <aside className="rounded-3xl bg-[#103e33] p-6 text-white">
      <p className="text-sm text-[#bfead9]">Current plan</p>
      <p className="mb-4 mt-1 text-2xl font-semibold">{status?.activeUntil ? 'Plus · Test access' : 'Free'}</p>
      <ul className="space-y-3 border-t border-white/20 pt-4 text-sm">
        <li>✓ Discovery</li><li>✓ Checklists</li><li>✓ Applications</li>
        {status?.activeUntil && <li>✓ Calendar export</li>}
      </ul>
    </aside>
    <section className={ui.panel + ' space-y-4'}>
      <h2 className={ui.sectionTitle}>Take your application dates with you</h2>
      <p>Plus adds a calendar file for your active application targets. It leaves out your private notes.</p>
      {!config ? <p className={ui.note}>Checkout is disabled. Your free features are unchanged.</p> : <>
        <p className="my-4 font-semibold">Paystack test mode · {(config.amount / 100).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })} for 30 days</p>
        <p className={ui.note}>Use test payment details only. No real payments or automatic renewals. Search limits stay the same.</p>
        {state === 'unavailable' && <p role="alert">Could not start checkout. Reload to check for a pending payment.</p>}
        {state === 'unconfirmed' && <p role="alert">Payment could not be confirmed. Complete the test checkout and check again.</p>}
        {!status?.activeUntil && !status?.pending && status?.lastEvent &&
          <p role="status">{status.lastEvent === 'cancelled' ? 'Test access cancelled.' :
            status.lastEvent === 'refunded' ? 'Refund processed. Test access has ended.' :
            'Pass expired. Start a new checkout to renew for another 30 days.'}</p>}
        {status?.activeUntil ? <>
          <p className="my-4">Test access expires {status.activeUntil.toUTCString()}. Import the downloaded file into your calendar.</p>
          <a className={ui.primaryButton} href="/api/application-calendar" download>Download calendar</a>
        </> : status?.pending ?
          <form className="mt-4" action={verifyAction}><p>Check the payment after returning from Paystack. Abandoned checkouts expire after 30 minutes.</p><button className={ui.primaryButton}>Verify test payment</button></form> :
          <form className="mt-4" action={checkoutAction}><input type="hidden" name="amount" value={config.amount}/><button className={ui.primaryButton}>Start test checkout</button></form>}
        {status?.cancellable && (status.pending || status.activeUntil) &&
          <details className="mt-6">
            <summary className="cursor-pointer">Cancel test {status.pending ? 'checkout' : 'pass'}</summary>
            <form action={cancelTestPass} className="mt-3 grid gap-3">
              <input type="hidden" name="reference" value={status.cancellable}/>
              <label><input type="checkbox" name="confirm" value="yes" required/> End this test checkout or pass immediately. This does not request a refund.</label>
              <button className={ui.primaryButton}>Confirm cancellation</button>
            </form>
          </details>}
      </>}
    </section>
    </div>
  </main>;
}
