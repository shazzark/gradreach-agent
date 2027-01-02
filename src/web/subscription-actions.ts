'use server';

import { redirect } from 'next/navigation';
import { currentSubscription } from './subscription.ts';
import { subscriptionConfig } from '../infrastructure/test-subscription.ts';

export async function checkoutAction(form: FormData) {
  const subscription = await currentSubscription();
  const config = subscriptionConfig(process.env);
  const failed = '/profile/plan?state=unavailable';
  if (!config || form.get('amount') !== String(config.amount)) redirect(failed);
  const target = await subscription.begin(config).catch(() => failed);
  redirect(target);
}

export async function verifyAction() {
  const subscription = await currentSubscription();
  const config = subscriptionConfig(process.env);
  const paid = config && await subscription.verify(config).catch(() => false);
  redirect(paid ? '/profile/plan' : '/profile/plan?state=unconfirmed');
}

export async function cancelTestPass(form: FormData) {
  const subscription = await currentSubscription();
  const reference = form.get('reference');
  if (subscriptionConfig(process.env) && typeof reference === 'string' && form.get('confirm') === 'yes') {
    await subscription.end(reference, 'cancelled');
  }
  redirect('/profile/plan');
}
