import { recordEvent } from './monitor-events.ts';
import { createHash, randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { z } from 'zod';
import { safeFailureRecord } from './sanitized-failure.ts';

export type UsageKind = 'search' | 'extraction' | 'chat' | 'web_chat';
export interface UsageMeter {
  measure<T>(kind: UsageKind, model: string, operation: (report: (metadata: unknown) => void) => Promise<T>): Promise<T>;
}
export class UsageLimitError extends Error {
  constructor() { super('Research spending limit reached or pricing unavailable'); }
}

const rate = z.number().min(0).max(100000);
const dollars = z.number().min(0).max(1000000);
const policySchema = z.strictObject({
  model: z.string().regex(/^(?:gemini|deepseek)-[a-z0-9.-]{1,93}$/),
  inputPerMillion: rate, outputPerMillion: rate, perGroundingQuery: rate,
  reservePerCall: dollars.min(0.000001), accountMonthly: dollars, projectMonthly: dollars,
});
type Policy = z.infer<typeof policySchema>;

export function usagePolicy(value: string | undefined): Policy | undefined {
  if (value === undefined) return undefined;
  try { return policySchema.parse(JSON.parse(value)); }
  catch { throw new UsageLimitError(); }
}

export function usageOwner(userId: string, owner = process.env.GRADREACH_OWNER_ACCOUNT_ID) {
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(userId) && userId === owner?.trim();
}

function count(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 100000000 ? value : null;
}

export function tokenUsage(value: unknown, kind: UsageKind) {
  const metadata = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const input = count(metadata.promptTokenCount);
  const output = count(metadata.candidatesTokenCount);
  const thinking = count(metadata.thoughtsTokenCount);
  const queries = kind === 'search' || kind === 'web_chat' ? count(metadata.groundingQueries) : 0;
  return { input, output, thinking, queries };
}

type Tokens = ReturnType<typeof tokenUsage>;
export function estimateMicros(tokens: Tokens, policy?: Policy): number | null {
  if (!policy || tokens.input === null || tokens.output === null ||
      (tokens.queries === null && policy.perGroundingQuery > 0)) return null;
  return Math.ceil(tokens.input * policy.inputPerMillion +
    (tokens.output + (tokens.thinking ?? 0)) * policy.outputPerMillion +
    (tokens.queries ?? 0) * policy.perGroundingQuery * 1e6);
}

function issue(error: unknown) {
  if (error && typeof error === 'object' && 'issue' in error) {
    const code = error.issue;
    if (code === 'billing' || code === 'quota' || code === 'key' || code === 'limited') return code;
  }
  const failure = safeFailureRecord(error);
  if (failure.statusCode === 429) return 'limited';
  if (failure.statusCode === 401 || failure.statusCode === 403) return 'access';
  if (failure.statusCode === 404) return 'model';
  return failure.kind === 'timeout' ? 'timeout' : 'unavailable';
}

type Event = Tokens & {
  _id: string; account: string; month: string; kind: UsageKind; model: string; updatedAt: Date;
  state: 'pending' | 'ok' | ReturnType<typeof issue>; estimate: number | null;
};
type Budget = { _id: string; total: number; accounts: Record<string, number> };
export type UsageRow = {
  account: string; kind: UsageKind; model: string; calls: number; failed: number; pending: number;
  input: number; output: number; thinking: number; queries: number; missingTokens: number; missingQueries: number;
  estimate: number; unknownCost: number; state: Event['state']; updatedAt: Date;
};

const accountKey = (userId: string) => createHash('sha256').update(userId).digest('hex');
const micros = (usd: number) => Math.round(usd * 1e6);

export function budgetStatus(used: number, limit: number, reserve: number) {
  const remaining = Math.max(0, limit - used);
  const status = remaining < reserve ? 'blocked' : used >= limit * 0.8 ? 'warning' : 'available';
  return { used, limit, remaining, status };
}

export class UsageStore implements UsageMeter {
  private readonly db: Db;
  private readonly events;
  private readonly budgets;
  private readonly account: string;
  private readonly userId: string;
  private readonly policyValue: string | undefined;
  private readonly clock: () => Date;

  constructor(db: Db, userId: string, policyValue = process.env.GRADREACH_USAGE_POLICY, clock = () => new Date()) {
    if (!userId.trim()) throw new Error('Missing account');
    this.db = db;
    this.userId = userId;
    this.account = accountKey(userId);
    this.events = db.collection<Event>('research_usage');
    this.budgets = db.collection<Budget>('research_budgets');
    this.policyValue = policyValue;
    this.clock = clock;
  }

  async measure<T>(kind: UsageKind, model: string, operation: (report: (metadata: unknown) => void) => Promise<T>): Promise<T> {
    const policy = usagePolicy(this.policyValue);
    const pricedBrave = kind === 'search' && model === 'brave-search' && policy?.model.startsWith('deepseek-');
    if (policy && model !== policy.model && !pricedBrave) throw new UsageLimitError();
    const now = this.clock();
    const month = now.toISOString().slice(0, 7);
    const account = this.account;
    const field = 'accounts.' + account;
    const reserve = policy ? micros(policy.reservePerCall) : 0;
    if (policy) {
      // One conditional write reserves both limits across every web and scheduler process.
      await this.budgets.updateOne({ _id: month }, { $setOnInsert: { total: 0, accounts: {} } }, { upsert: true });
      const cap = micros(policy.accountMonthly) - reserve;
      if (cap < 0) throw new UsageLimitError();
      const held = await this.budgets.updateOne({ _id: month, total: { $lte: micros(policy.projectMonthly) - reserve },
        $or: [{ [field]: { $exists: false } }, { [field]: { $lte: cap } }] },
        { $inc: { total: reserve, [field]: reserve } });
      if (!held.matchedCount) throw new UsageLimitError();
    }
    const _id = randomUUID();
    let tokens = tokenUsage(null, kind);
    await this.events.insertOne({ _id, account, month, kind, model, ...tokens, state: 'pending', updatedAt: now, estimate: null });
    const started = performance.now();
    let httpStatus: number | undefined;
    let state: Event['state'] = 'ok';
    try {
      return await operation(metadata => { tokens = tokenUsage(metadata, kind); });
    } catch (error) {
      state = issue(error);
      httpStatus = safeFailureRecord(error).statusCode;
      throw error;
    } finally {
      const estimate = estimateMicros(tokens, policy);
      await recordEvent(this.db, {
        userId: this.userId, category: model === 'brave-search' ? 'brave' : model.startsWith('deepseek-') ? 'deepseek' : 'gemini', action: kind, model, durationMs: Math.round(performance.now() - started),
        status: state === 'ok' ? 'success' : 'failed', ...(state !== 'ok' ? { reason: state } : {}),
        ...(httpStatus ? { httpStatus } : {}),
        ...(tokens.input !== null ? { input: tokens.input } : {}),
        ...(tokens.output !== null ? { output: tokens.output } : {}),
        ...(tokens.queries !== null ? { queries: tokens.queries } : {}),
        ...(tokens.thinking !== null ? { thinking: tokens.thinking } : {}),
        ...(estimate !== null ? { cost: estimate } : {}),
      }, _id);
      await this.events.updateOne({ _id, account }, { $set: { ...tokens, state, estimate, updatedAt: this.clock() } });
      // An unknown bill (including a crash or timeout) keeps the reservation.
      if (policy && estimate !== null && estimate !== reserve) {
        const delta = estimate - reserve;
        await this.budgets.updateOne({ _id: month }, { $inc: { total: delta, [field]: delta } });
      }
    }
  }

  async snapshot(project = false) {
    if (project && !usageOwner(this.userId)) throw new Error('Forbidden');
    const month = this.clock().toISOString().slice(0, 7);
    const missing = (field: string) => ({ $eq: ['$' + field, null] });
    const tally = (condition: object) => ({ $sum: { $cond: [condition, 1, 0] } });
    const rows = await this.events.aggregate<UsageRow>([
      { $match: { month, ...(project ? {} : { account: this.account }) } },
      { $sort: { updatedAt: -1 } },
      { $group: { _id: { account: '$account', kind: '$kind', model: '$model' },
        account: { $first: { $substrBytes: ['$account', 0, 12] } }, kind: { $first: '$kind' }, model: { $first: '$model' },
        calls: { $sum: 1 }, failed: tally({ $not: [{ $in: ['$state', ['ok', 'pending']] }] }),
        pending: tally({ $eq: ['$state', 'pending'] }), state: { $first: '$state' }, updatedAt: { $first: '$updatedAt' },
        input: { $sum: '$input' }, output: { $sum: '$output' }, thinking: { $sum: '$thinking' }, queries: { $sum: '$queries' },
        missingTokens: tally({ $or: [missing('input'), missing('output')] }), missingQueries: tally(missing('queries')),
        estimate: { $sum: '$estimate' }, unknownCost: tally(missing('estimate')) } },
      { $project: { _id: 0 } }, { $sort: { updatedAt: -1 } },
    ]).toArray();
    let policy;
    try { policy = usagePolicy(this.policyValue); }
    catch { return { rows, month, configuration: 'invalid' as const, budget: null }; }
    if (!policy) return { rows, month, configuration: 'unpriced' as const, budget: null };
    const stored = await this.budgets.findOne({ _id: month });
    const reserve = micros(policy.reservePerCall);
    const projectBudget = budgetStatus(stored?.total ?? 0, micros(policy.projectMonthly), reserve);
    const personal = budgetStatus(stored?.accounts[this.account] ?? 0, micros(policy.accountMonthly), reserve);
    return { rows, month, configuration: 'priced' as const, budget: project ? projectBudget : personal,
      projectBlocked: projectBudget.status === 'blocked' };
  }
}
