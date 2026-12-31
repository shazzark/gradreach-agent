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

  async verify(config: Config) {
    const plan = await this.plans.findOne({ _id: this.id });
    if (!plan?.pending) return !!plan?.activeUntil && plan.activeUntil > this.now();
    const { amount, reference, started } = plan.pending;
    if (this.now().getTime() - started.getTime() >= 30 * 60000 || !/^gr-[a-f0-9-]{36}$/.test(reference)) return false;
    const data = receipt.parse(await this.paystack(config, 'verify/' + reference)).data;
    const paid = Date.parse(data.paid_at);
    if (data.reference !== reference || data.amount !== amount || data.customer.email !== alias(reference) ||
        paid < started.getTime() - 60000 || paid > this.now().getTime() + 60000) return false;
    const activeUntil = new Date(paid + 30 * day);
    const result = await this.plans.updateOne({ _id: this.id, 'pending.reference': reference },
      { $set: { activeUntil }, $unset: { pending: '' } });
    return !!result.matchedCount || !!(await this.status()).activeUntil;
  }
}
