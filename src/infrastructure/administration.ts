import type { Db } from 'mongodb';
import { z } from 'zod';
import { usageOwner, usagePolicy } from './usage.ts';

const accountCommand = z.strictObject({
  action: z.enum(['suspend', 'restore', 'revoke']),
  target: z.uuid(),
  version: z.string().regex(/^(0|[1-9]\d{0,9})$/).transform(Number),
  confirmed: z.literal('yes'),
});
const threshold = z.strictObject({
  action: z.literal('threshold'), percent: z.string().regex(/^(?:[1-9]\d?|100)$/).transform(Number),
});
const report = z.strictObject({
  action: z.literal('report'), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  usd: z.string().regex(/^\d{1,7}(?:\.\d{1,6})?$/).transform(v => Math.round(Number(v) * 1e6)),
});
const command = z.discriminatedUnion('action', [accountCommand, threshold, report]);

type Session = { id: string; tokenVersion: number };
type Audit = { by: string; at: Date; action: z.infer<typeof command>['action']; value?: number };
type Account = {
  _id: string; emailVerifiedAt: Date | null; createdAt: Date; suspendedAt?: Date | null;
  tokenVersion: number; adminHistory?: Audit[];
};
type Setting = { _id: string; value: number; adminHistory: Audit[] };
type Trend = {
  _id: { month: string; model: string }; calls: number; failed: number; pending: number;
  input: number; output: number; queries: number; quota: number; billing: number;
  unknown: number; estimate: number;
};

export class AccessDenied extends Error {}

export function reportingMonths(now: Date) {
  return [0, 1, 2].map(offset =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1)).toISOString().slice(0, 7));
}

export function spendingSignal(used: number, limit: number, reserve: number, percent: number): 'blocked' | 'warning' | 'available' {
  if (limit - used < reserve) return 'blocked';
  return used * 100 >= limit * percent ? 'warning' : 'available';
}

// Accept only an authenticated session supplied by server code. The configured
// account is the sole administrator. No JWT role, email or request field grants it.
export class Administration {
  private readonly db: Db;
  private readonly session: Session;
  private readonly accounts;
  private readonly settings;

  constructor(db: Db, session: Session) {
    this.db = db;
    this.session = session;
    this.accounts = db.collection<Account>('users');
    this.settings = db.collection<Setting>('admin_settings');
  }

  private async authorize() {
    const { id, tokenVersion } = this.session;
    if (!usageOwner(id) || !Number.isSafeInteger(tokenVersion) ||
        !await this.accounts.findOne({ _id: id, tokenVersion, suspendedAt: null, emailVerifiedAt: { $type: 'date' } },
          { projection: { _id: 1 } })) throw new AccessDenied();
    return id;
  }

  async apply(input: unknown) {
    const by = await this.authorize();
    const parsed = command.safeParse(input);
    if (!parsed.success) return false;
    const cmd = parsed.data;
    const at = new Date();
    const audit = { by, at, action: cmd.action };
    // Co-locate each audit event with the state change so even standalone
    // Mongo applies both or neither. Never write a user-provided free-text reason.
    if (cmd.action === 'threshold' || cmd.action === 'report') {
      if (cmd.action === 'report' && !reportingMonths(at).includes(cmd.month)) return false;
      const value = cmd.action === 'threshold' ? cmd.percent : cmd.usd;
      await this.settings.updateOne({ _id: cmd.action === 'threshold' ? 'threshold' : cmd.month },
        { $set: { value }, $push: { adminHistory: { ...audit, value } } }, { upsert: true });
      return true;
    }
    if (cmd.target.toLowerCase() === by.toLowerCase()) return false;
    const condition = cmd.action === 'revoke' ? {} :
      { suspendedAt: cmd.action === 'restore' ? { $ne: null } : null };
    const result = await this.accounts.updateOne({ _id: cmd.target, tokenVersion: cmd.version, ...condition }, {
      $inc: { tokenVersion: 1 }, $push: { adminHistory: audit },
      $set: { updatedAt: at, ...(cmd.action === 'revoke' ? {} : { suspendedAt: cmd.action === 'restore' ? null : at }) },
    });
    return result.modifiedCount === 1;
  }

  async dashboard(after?: string) {
    const owner = await this.authorize();
    const db = this.db;
    const now = new Date();
    const months = reportingMonths(now);
    const start = new Date(months[0] + '-01T00:00:00Z');
    const previous = new Date(months[1] + '-01T00:00:00Z');
    const cursor = z.uuid().safeParse(after);
    const tally = (condition: object) => ({ $sum: { $cond: [condition, 1, 0] } });
    const [accounts, audit, settings, members, signins, mailFailures, runs, sources, plans, trends, budget, extracted, unresolved, payments] = await Promise.all([
      this.accounts.find(cursor.success ? { _id: { $gt: cursor.data } } : {}, {
        projection: { _id: 1, emailVerifiedAt: 1, createdAt: 1, suspendedAt: 1, tokenVersion: 1 },
      }).sort({ _id: 1 }).limit(13).toArray(),
      this.accounts.aggregate<Audit & { target: string }>([
        { $project: { adminHistory: 1 } },
        { $unionWith: { coll: 'admin_settings', pipeline: [{ $project: { adminHistory: 1 } }] } },
        { $unwind: '$adminHistory' }, { $sort: { 'adminHistory.at': -1 } }, { $limit: 12 },
        { $replaceWith: { $mergeObjects: ['$adminHistory', { target: '$_id' }] } },
      ]).toArray(),
      this.settings.find({ _id: { $in: ['threshold', ...months] } }, { projection: { value: 1 } }).toArray(),
      this.accounts.countDocuments({ createdAt: { $gte: start } }),
      db.collection('auth_audit_logs').aggregate<{ active: number; previous: number; returning: number }>([
        { $match: { action: 'login_success', userId: { $type: 'string' }, createdAt: { $gte: previous } } },
        { $group: { _id: '$userId', first: { $min: '$createdAt' }, last: { $max: '$createdAt' } } },
        { $group: { _id: null, active: tally({ $gte: ['$last', start] }), previous: tally({ $lt: ['$first', start] }),
          returning: tally({ $and: [{ $lt: ['$first', start] }, { $gte: ['$last', start] }] }) } },
      ]).next(),
      db.collection('auth_audit_logs').countDocuments({ action: 'mail_failure', createdAt: { $gte: start } }),
      db.collection('workspace_discovery_job_runs').aggregate<{ total: number; failed: number; running: number }>([
        { $match: { updatedAt: { $gte: start } } },
        { $group: { _id: null, total: { $sum: 1 }, failed: tally({ $eq: ['$run.state', 'failed'] }),
          running: tally({ $eq: ['$run.state', 'running'] }) } },
      ]).next(),
      db.collection('workspace_discovery_leads').aggregate<{ trusted: number; unverified: number }>([
        { $group: { _id: null, trusted: tally({ $eq: ['$candidate.evidenceStatus', 'trusted-host'] }),
          unverified: tally({ $eq: ['$candidate.evidenceStatus', 'unverified-host'] }) } },
      ]).next(),
      db.collection('test_subscriptions').countDocuments({ activeUntil: { $gt: now } }),
      db.collection('research_usage').aggregate<Trend>([
        { $match: { month: { $in: months } } },
        { $group: { _id: { month: '$month', model: '$model' }, calls: { $sum: 1 },
          failed: tally({ $not: [{ $in: ['$state', ['pending', 'ok']] }] }), pending: tally({ $eq: ['$state', 'pending'] }),
          input: { $sum: '$input' }, output: { $sum: '$output' }, queries: { $sum: '$queries' },
          quota: tally({ $in: ['$state', ['limited', 'quota']] }), billing: tally({ $eq: ['$state', 'billing'] }),
          unknown: tally({ $eq: ['$estimate', null] }), estimate: { $sum: '$estimate' } } },
        { $sort: { '_id.model': 1 } },
      ]).toArray(),
      db.collection<{ _id: string; total: number }>('research_budgets').findOne({ _id: months[0]! }, { projection: { total: 1 } }),
      db.collection('extraction_pages').aggregate<{ programs: number; scholarships: number }>([
        { $group: { _id: null, programs: { $sum: { $size: { $ifNull: ['$programs', []] } } },
          scholarships: { $sum: { $size: { $ifNull: ['$scholarships', []] } } } } },
      ]).next(),
      db.collection('support_cases').countDocuments({ closed: { $exists: false } }),
      db.collection('test_subscriptions').aggregate<{ verified: number; refunded: number }>([
        { $unwind: '$history' }, { $match: { 'history.at': { $gte: start } } },
        { $group: { _id: null, verified: tally({ $eq: ['$history.event', 'verified'] }),
          refunded: tally({ $eq: ['$history.event', 'refunded'] }) } },
      ]).next(),
    ]);
    const percent = settings.find(s => s._id === 'threshold')?.value ?? 80;
    let signal: 'invalid' | 'unpriced' | ReturnType<typeof spendingSignal> = 'unpriced';
    try {
      const policy = usagePolicy(process.env.GRADREACH_USAGE_POLICY);
      if (policy) signal = spendingSignal(budget?.total ?? 0, Math.round(policy.projectMonthly * 1e6),
        Math.round(policy.reservePerCall * 1e6), percent);
    } catch { signal = 'invalid'; }
    const history = months.map(month => {
      const models = trends.filter(row => row._id.month === month);
      const reported = settings.find(s => s._id === month)?.value;
      const estimate = models.reduce((sum, m) => sum + m.estimate, 0);
      const unknown = models.reduce((sum, m) => sum + m.unknown, 0);
      return { month, models, estimate, reported, unknown,
        difference: reported === undefined || unknown ? null : reported - estimate };
    });
    return { owner, audit, accounts: accounts.slice(0, 12), next: accounts.length > 12 ? accounts[11]!._id : null,
      members, signins, mailFailures, runs, sources, plans, extracted, unresolved, payments, history, signal, percent, now };
  }
}
