import { randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { z } from 'zod';

export function subscriptionConfig(env: Record<string, string | undefined>) {
  const key = env.PAYSTACK_TEST_SECRET_KEY;
  const amount = env.GRADREACH_PLUS_KOBO;
  if (!key && !amount) return null;
  if (!key || !/^sk_test_[a-zA-Z0-9]+$/.test(key) || !amount || !/^[1-9]\d{3,8}$/.test(amount)) return null;
  try {
    const url = new URL(env.AUTH_URL ?? '');
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost')) ||
        url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
    return { key, amount: Number(amount), callback: url.origin + '/profile/plan' };
  } catch { return null; }
}

type Plan = {
  _id: string;
  activeUntil?: Date;
  activeReference?: string;
  history?: { reference: string; at: Date; event: 'verified' | 'cancelled' | 'refunded' }[];
  pending?: { reference: string; amount: number; started: Date };
};
type Config = NonNullable<ReturnType<typeof subscriptionConfig>>;
const day = 86400000;
const checkout = z.object({ status: z.literal(true), data: z.object({ reference: z.string(), authorization_url: z.string() }) });
const receipt = z.object({ status: z.literal(true), data: z.object({
  status: z.literal('success'), domain: z.literal('test'), currency: z.literal('NGN'), amount: z.int().positive(),
  reference: z.string(), paid_at: z.iso.datetime({ offset: true }), customer: z.object({ email: z.string() }),
}) });
const alias = (reference: string) => reference + '@example.com';

export class TestSubscription {
  private readonly plans;
  private readonly id: string;
  private readonly request: typeof fetch;
  private readonly now: () => Date;

  constructor(db: Db, id: string, request = fetch, now = () => new Date()) {
    if (!id.trim()) throw new Error('Missing account');
    this.plans = db.collection<Plan>('test_subscriptions');
    this.id = id;
    this.request = request;
    this.now = now;
  }

  async status() {
    const plan = await this.plans.findOne({ _id: this.id });
    const now = this.now();
    return {
      activeUntil: plan?.activeUntil && plan.activeUntil > now ? plan.activeUntil : null,
      cancellable: plan?.pending?.reference ?? (plan?.activeUntil && plan.activeUntil > now ? plan.activeReference : undefined),
      lastEvent: plan?.history?.at(-1)?.event,
      pending: !!plan?.pending && plan.pending.started.getTime() > now.getTime() - 30 * 60000,
    };
  }

  private async paystack(config: Config, path: string, payload?: object) {
    if (!/^sk_test_[a-zA-Z0-9]+$/.test(config.key)) throw new Error('Test mode only');
    const response = await this.request('https://api.paystack.co/transaction/' + path, {
      redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json' },
      ...(payload ? { method: 'POST', body: JSON.stringify(payload) } : {}),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Test checkout unavailable');
    }
    return response.json();
  }

  async begin(config: Config) {
    const now = this.now();
    const reference = 'gr-' + randomUUID();
    const pending = { reference, amount: config.amount, started: now };
    const _id = this.id;
    // A duplicate key on a simultaneous checkout leaves the first reservation intact.
    await this.plans.updateOne({ _id, $and: [
      { $or: [{ activeUntil: { $exists: false } }, { activeUntil: { $lte: now } }] },
      { $or: [{ pending: { $exists: false } }, { 'pending.started': { $lte: new Date(now.getTime() - 30 * 60000) } }] },
    ] }, { $set: { pending } }, { upsert: true });
    try {
      const result = checkout.parse(await this.paystack(config, 'initialize', {
        reference, email: alias(reference), amount: config.amount, currency: 'NGN', callback_url: config.callback,
      })).data;
      const url = new URL(result.authorization_url);
      if (result.reference !== reference || url.origin !== 'https://checkout.paystack.com' || url.username || url.password ||
          !/^\/[A-Za-z0-9_-]+$/.test(url.pathname) || url.search || url.hash) throw new Error('Invalid checkout');
      return url.href;
    } catch {
      await this.plans.updateOne({ _id, 'pending.reference': reference }, { $unset: { pending: '' } });
      throw new Error('Checkout unavailable');
    }
  }

  // Match the checkout shown in this browser tab. A stale cancellation or
  // replayed refund must never revoke a subsequent pass.
  async end(reference: string, event: 'cancelled' | 'refunded') {
    if (!/^gr-[a-f0-9-]{36}$/.test(reference)) return false;
    const result = await this.plans.updateOne({ _id: this.id, $or: [
      { 'pending.reference': reference },
      { activeReference: reference, pending: { $exists: false } },
    ] }, {
      $unset: { pending: '', activeReference: '', activeUntil: '' },
      $push: { history: { event, at: this.now(), reference } },
    });
    return result.matchedCount === 1;
  }

  async verify(config: Config, expectedReference?: string) {
    const plan = await this.plans.findOne({ _id: this.id });
    if (expectedReference && plan?.pending?.reference !== expectedReference) return false;
    if (!plan?.pending) return !!plan?.activeUntil && plan.activeUntil > this.now();
    const { amount, reference, started } = plan.pending;
    if (this.now().getTime() - started.getTime() >= 30 * 60000 || !/^gr-[a-f0-9-]{36}$/.test(reference)) return false;
    const data = receipt.parse(await this.paystack(config, 'verify/' + reference)).data;
    const paid = Date.parse(data.paid_at);
    if (data.reference !== reference || data.amount !== amount || data.customer.email !== alias(reference) ||
        paid < started.getTime() - 60000 || paid > this.now().getTime() + 60000) return false;
    const activeUntil = new Date(paid + 30 * day);
    const result = await this.plans.updateOne({ _id: this.id, 'pending.reference': reference },
      { $set: { activeUntil, activeReference: reference }, $unset: { pending: '' },
        $push: { history: { reference, at: this.now(), event: 'verified' } } });
    return !!result.matchedCount || !!(await this.status()).activeUntil;
  }
}

// Only the locally reserved reference identifies an account. Never trust a
// customer address, amount, expiry or account ID from a notification.
export async function reconcileTestPayment(db: Db, config: Config,
  event: { type: 'charge.success' | 'refund.processed'; reference: string },
  request = fetch, now = () => new Date()) {
  const plans = db.collection<Plan>('test_subscriptions');
  const { reference } = event;
  const plan = await plans.findOne(event.type === 'charge.success' ? { 'pending.reference': reference } :
    { $or: [{ 'pending.reference': reference }, { activeReference: reference }] }, { projection: { _id: 1 } });
  if (!plan) return;
  const subscription = new TestSubscription(db, plan._id, request, now);
  if (event.type === 'refund.processed') await subscription.end(reference, 'refunded');
  else await subscription.verify(config, reference);
}
