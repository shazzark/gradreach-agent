import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { recordEvent } from '../infrastructure/monitor-events.ts';
import { MongoServerError, MongoError, type Db } from 'mongodb';
import { z } from 'zod';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  tokenVersion: number;
}

interface User extends SessionUser {
  _id: string;
  passwordHash: string | null;
  suspendedAt?: Date | null;
  googleSubject?: string;
  googleLink?: { hash: string; expires: Date; version: number };
  emailVerifiedAt: Date | null;
  failedLoginCount: number;
  lockedUntil: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface Challenge {
  _id: string;
  userId: string;
  nonce: string;
  codeHash?: string;
  tokenHash?: string;
  expiresAt: Date;
  attempts: number;
  usedAt: Date | null;
  createdAt: Date;
}

interface RateLimit {
  _id: string;
  failedCount: number;
  lastFailureAt: Date;
  lockedUntil: Date;
}

interface ResetTicket {
  _id: string;
  userId: string;
  tokenVersion: number;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

type Purpose = 'verify' | 'reset';
type SendCode = (email: string, code: string, purpose: Purpose) => Promise<void>;
type SendWelcome = (email: string, userId: string) => Promise<void>;
type Action = 'signup' | 'verify_email' | 'login_success' | 'login_fail' | 'account_locked'
  | 'password_reset_request' | 'password_reset_success' | 'logout' | 'google_link' | 'google_unlink';

export class AuthError extends Error {
  status: number;
  lockedUntil: Date | undefined;
  constructor(message: string, status = 400, lockedUntil?: Date) {
    super(message);
    this.status = status;
    this.lockedUntil = lockedUntil;
  }
}

type Rejection = 'google_link_required' | 'google_identity_unverified' | 'account_suspended'
  | 'google_link_expired' | 'google_link_invalid' | 'google_identity_conflict';
export class GoogleRejection extends AuthError {
  readonly reason: Rejection;
  readonly userId: string | undefined;
  constructor(reason: Rejection, userId?: string) {
    super('Invalid email or password', 401);
    this.reason = reason;
    this.userId = userId;
  }
}

export function googleFailure(error: unknown) {
  if (error instanceof GoogleRejection) return error.reason;
  if (error instanceof MongoError) return 'database_failure';
  return 'authentication_unavailable';
}

const address = z.object({ email: z.string().trim().max(254).email().toLowerCase() });
const googleProfile = address.extend({
  sub: z.string().min(1).max(255).regex(/^[!-~]+$/),
  email_verified: z.literal(true),
  name: z.string().trim().min(1).max(100).catch('Student'),
});

export function verifiedGoogleIdentity(profile: unknown, providerId: string) {
  const parsed = googleProfile.safeParse(profile);
  return parsed.success && parsed.data.sub === providerId ? parsed.data : null;
}

const password = z.string().min(8).max(72).regex(/\p{L}/u).regex(/\d/).refine((value) => !bcrypt.truncates(value));
const registration = address.extend({ name: z.string().trim().min(1).max(100), password });
const credentials = address.extend({ password: z.string().min(1).max(72).refine((value) => !bcrypt.truncates(value)) });
const verification = address.extend({ code: z.string().regex(/^\d{6}$/) });
const resetInput = z.object({ ticket: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password });
const MINUTE = 60_000;
// Keep username misses on the same bcrypt cost path as existing accounts.
const DUMMY_HASH = '$2b$12$ECbMWHQvRlRqR0WwrSwxw.kihbfXTcLOHOJ6ldf9qwLBQxjED5MWe';
const invalidLogin = () => new AuthError('Invalid email or password', 401);
const invalidCode = () => new AuthError('Invalid or expired code');
class DeliveryFailure extends AuthError {
  readonly reason: string;
  readonly httpStatus: number | undefined;
  constructor(reason: string, httpStatus?: number) {
    super('Email delivery unavailable', 503);
    this.reason = reason;
    this.httpStatus = httpStatus;
  }
}
const mailFailure = (reason = 'delivery_unavailable', httpStatus?: number) => new DeliveryFailure(reason, httpStatus);
const duplicate = (error: unknown) => error instanceof MongoServerError && error.code === 11000;

// Provider bodies are untrusted and can contain addresses or other personal data.
// Only a fixed set of error identifiers may ever reach the log.
const resendErrorNames = new Set([
  'validation_error', 'invalid_api_key', 'missing_api_key', 'restricted_api_key',
  'invalid_access', 'invalid_from_address', 'invalid_to_address', 'invalid_parameter',
  'missing_required_field', 'domain_not_found', 'rate_limit_exceeded',
  'application_error', 'internal_server_error', 'insufficient_quota', 'invalid_region',
]);

type ResendDiagnostic = { code: string; hint?: 'sandbox_recipient' | 'sender_domain_unverified' };

async function safeResendDiagnostic(response: Response): Promise<ResendDiagnostic> {
  const reader = response.body?.getReader();
  if (!reader) return { code: 'unknown' };
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 4096) return { code: 'unknown' };
      chunks.push(part.value);
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object' && 'name' in body && typeof body.name === 'string'
      && resendErrorNames.has(body.name)) {
      const code = body.name;
      // Match only recognizable provider phrases. Never log arbitrary message text.
      if (response.status === 403 && code === 'validation_error' &&
          'message' in body && typeof body.message === 'string') {
        if (/only send testing emails to your own email address/i.test(body.message)) {
          return { code, hint: 'sandbox_recipient' };
        }
        if (/domain (?:is not|has not been) verified/i.test(body.message)) {
          return { code, hint: 'sender_domain_unverified' };
        }
      }
      return { code };
    }
  } catch {
    // Do not expose malformed response bodies or parsing errors.
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return { code: 'unknown' };
}

function validSender(from: string): boolean {
  if (/[\r\n]/.test(from)) return false;
  const display = from.match(/^[^<>]+\s*<([^<>\s]+)>$/);
  return address.shape.email.safeParse(display ? display[1] : from).success;
}

export function accountMailer(): { sendCode: SendCode; sendWelcome: SendWelcome } {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.AUTH_MAIL_FROM?.trim() || process.env.EMAIL_FROM?.trim();
  if (!key || !from) {
    if (!key) console.error('[account-mail] missing_resend_api_key');
    if (!from) console.error('[account-mail] missing_sender');
    throw mailFailure();
  }
  // Reject malformed secrets rather than silently changing their bytes.
  if (key !== key.trim() || /\s/.test(key)) {
    console.error('[account-mail] invalid_resend_api_key_configuration');
    throw mailFailure();
  }
  if (!validSender(from)) {
    console.error('[account-mail] invalid_sender_configuration');
    throw mailFailure();
  }
  async function send(email: string, subject: string, text: string, idempotencyKey?: string) {
    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
        body: JSON.stringify({ from, to: [email], subject, text }),
      });
    } catch (error) {
      const category = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
        ? 'delivery_timeout' : 'delivery_network_failed';
      console.error('[account-mail] %s', category);
      throw mailFailure(category);
    }
    if (!response.ok) {
      const category = response.status === 401 ? 'delivery_auth_failed'
        : response.status === 403 ? 'delivery_forbidden'
        : response.status === 429 ? 'delivery_rate_limited'
          : response.status >= 500 ? 'delivery_provider_failed' : 'delivery_rejected';
      const { code, hint } = await safeResendDiagnostic(response);
      console.error('[account-mail] %s status=%d code=%s hint=%s', category, response.status, code, hint ?? 'unknown');
      throw mailFailure(hint ?? category, response.status);
    }
    await response.body?.cancel().catch(() => undefined);
  }
  return {
    sendCode: (email, code, purpose) => send(email,
      purpose === 'verify' ? 'Verify your GradReach email' : 'Reset your GradReach password',
      'Your GradReach code is ' + code + '. It expires in 15 minutes. Never share this code.'),
    sendWelcome: (email, userId) => send(email, 'Welcome to GradReach',
      'Welcome to GradReach. Your email address has been verified and you can now sign in.',
      `gradreach-welcome/${userId}`),
  };
}

function publicUser({ id, name, email, role, tokenVersion }: User): SessionUser {
  return { id, name, email, role, tokenVersion };
}

export async function createAccountAuth(
  db: Db, context: { ip: string; userAgent: string }, sendCode?: SendCode, clock = () => new Date(), sendWelcome?: SendWelcome,
) {
  if (!process.env.AUTH_SECRET || Buffer.byteLength(process.env.AUTH_SECRET, 'utf8') < 32) {
    throw new AuthError('Authentication unavailable', 503);
  }
  const secret = process.env.AUTH_SECRET;
  const digest = (...parts: string[]) => createHmac('sha256', secret).update(JSON.stringify(parts)).digest('hex');
  const users = db.collection<User>('users');
  const verifyCodes = db.collection<Challenge>('email_verification_tokens');
  const resetCodes = db.collection<Challenge>('password_reset_tokens');
  const resetTickets = db.collection<ResetTicket>('password_reset_tickets');
  const limits = db.collection<RateLimit>('login_attempts');
  const cooldowns = db.collection<{ _id: string; until: Date; nonce?: string }>('auth_cooldowns');
  const auditLog = db.collection('auth_audit_logs');
  await Promise.all([
    users.createIndex({ email: 1 }, { unique: true }),
    users.createIndex({ googleSubject: 1 }, { unique: true, sparse: true }),
    verifyCodes.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    resetCodes.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    resetTickets.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    // Retain the first tier long enough to escalate after the initial lock expires.
    limits.createIndex({ lockedUntil: 1 }, { expireAfterSeconds: 3600 }),
    cooldowns.createIndex({ until: 1 }, { expireAfterSeconds: 0 }),
    auditLog.createIndex({ userId: 1, createdAt: -1 }),
  ]);

  async function audit(action: Action, email: string, userId?: string) {
    const failed = action === 'login_fail' || action === 'account_locked';
    await recordEvent(db, { action, ...(userId ? {userId} : {}), ...(failed
      ? { category: 'security', status: 'failed', reason: action } as const
      : { category: 'auth', status: 'success' } as const) });
    await auditLog.insertOne({
      action, ...(userId ? { userId } : {}), createdAt: clock(),
      emailHash: digest('email', email), ipHash: digest('ip', context.ip), userAgentHash: digest('ua', context.userAgent),
    });
  }

  // Unique _id makes concurrent claims for a cooldown mutually exclusive.
  async function claim(key: string, duration: number) {
    const now = clock();
    try {
      await cooldowns.updateOne({ _id: key, until: { $lte: now } },
        { $set: { until: new Date(now.getTime() + duration) } }, { upsert: true });
      return true;
    } catch (error) {
      if (duplicate(error)) return false;
      throw error;
    }
  }

  async function recordMailFailure(userId: string, action: string, error: unknown) {
    const failure = {
      reason: error instanceof DeliveryFailure ? error.reason : 'delivery_unavailable',
      ...(error instanceof DeliveryFailure && error.httpStatus ? { httpStatus: error.httpStatus } : {}),
    };
    await recordEvent(db, { category: 'mail', action, userId, status: 'failed', ...failure });
    await auditLog.insertOne({ action: 'mail_failure', userId, ...failure, createdAt: clock() })
      .catch(() => console.error('[account-mail] audit_failed'));
  }

  async function welcome(user: User) {
    try {
      const send = sendWelcome ?? (sendCode ? async () => {} : accountMailer().sendWelcome);
      await send(user.email, user.id);
      await recordEvent(db, { category: 'mail', action: 'welcome', userId: user.id, status: 'success' });
    } catch (error) {
      await recordMailFailure(user.id, 'welcome', error);
      console.error('[account-mail] welcome_delivery_failed');
    }
  }

  async function issue(user: User, purpose: Purpose, send: SendCode) {
    const codes = purpose === 'verify' ? verifyCodes : resetCodes;
    const now = clock();
    const code = randomInt(1_000_000).toString().padStart(6, '0');
    const nonce = randomUUID();
    const hash = digest(purpose, user.id, nonce, code);
    try {
      await codes.updateOne({ _id: user.id, createdAt: { $lte: new Date(now.getTime() - MINUTE) } }, { $set: {
        userId: user.id, nonce, createdAt: now, expiresAt: new Date(now.getTime() + 15 * MINUTE),
        attempts: 0, usedAt: null, ...(purpose === 'verify' ? { codeHash: hash } : { tokenHash: hash }),
      } }, { upsert: true });
    } catch (error) {
      if (duplicate(error)) return;
      throw error;
    }
    try { await send(user.email, code, purpose); }
    catch (error) { await recordMailFailure(user.id, purpose, error); throw mailFailure(); }
    await recordEvent(db, { category: 'mail', action: purpose, userId: user.id, status: 'success' });
  }

  async function consume(email: string, code: string, purpose: Purpose) {
    const user = await users.findOne({ email });
    const denied = async (): Promise<never> => {
      await recordEvent(db, { category: 'security', action: purpose, status: 'failed', reason: 'invalid_code',
        ...(user ? { userId: user.id } : {}) });
      throw invalidCode();
    };
    if (!user) return denied();
    const codes = purpose === 'verify' ? verifyCodes : resetCodes;
    const token = await codes.findOneAndUpdate(
      { _id: user.id, usedAt: null, expiresAt: { $gt: clock() }, attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } }, { returnDocument: 'after' },
    );
    if (!token) return denied();
    const expected = purpose === 'verify' ? token.codeHash : token.tokenHash;
    const supplied = digest(purpose, user.id, token.nonce, code);
    if (!expected || !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) return denied();
    const consumed = await codes.updateOne(
      { _id: user.id, nonce: token.nonce, usedAt: null, expiresAt: { $gt: clock() } }, { $set: { usedAt: clock() } },
    );
    if (consumed.modifiedCount !== 1) return denied();
    return user;
  }

  async function requestCode(input: unknown, purpose: Purpose) {
    const parsed = address.safeParse(input);
    if (!parsed.success) return;
    const { email } = parsed.data;
    const send = sendCode ?? accountMailer().sendCode;
    // Apply separate limits to the address and network source. A combined
    // IP/email key alone can be bypassed by varying either input.
    if (!await claim(digest('request-email', purpose, email), MINUTE) ||
        !await claim(digest('request-ip', purpose, context.ip), MINUTE)) {
      await recordEvent(db, { category: 'security', action: purpose, status: 'failed', reason: 'otp_throttled' });
      return;
    }
    const user = await users.findOne({ email });
    if (purpose === 'reset') await audit('password_reset_request', email, user?.id);
    if (!user || Boolean(user.emailVerifiedAt) !== (purpose === 'reset')) return;
    try { await issue(user, purpose, send); }
    catch (error) {
      // Delivery failures must not disclose account existence.
      if (!(error instanceof AuthError)) throw error;
    }
  }

  return {
    async signup(input: unknown) {
      const parsed = registration.safeParse(input);
      if (!parsed.success) throw new AuthError('Enter a name, valid email and password of 8–72 bytes including a letter and number');
      const { name, email, password } = parsed.data;
      const allowed = await claim(digest('signup-email', email), MINUTE)
        && await claim(digest('signup-ip', context.ip), MINUTE);
      // Permit one immediate retry to report an existing registration, without
      // allowing extra signup attempts, mail deliveries or unlimited lookups.
      const conflict = () => new AuthError('Account already exists', 409);
      if (allowed || await claim(digest('signup-retry-ip', context.ip), MINUTE)) {
        if (await users.findOne({ email }, { projection: { _id: 1 } })) throw conflict();
      }
      if (!allowed) throw new AuthError('Please try again later', 429);
      const send = sendCode ?? accountMailer().sendCode;
      const passwordHash = await bcrypt.hash(password, 12);
      const now = clock();
      const id = randomUUID();
      const user: User = {
        id, _id: id, email, name, passwordHash, role: 'user', tokenVersion: 0, failedLoginCount: 0,
        emailVerifiedAt: null, lockedUntil: null, lastLoginAt: null, createdAt: now, updatedAt: now,
      };
      try { await users.insertOne(user); }
      catch (error) {
        // Concurrent inserts are resolved by the unique email index.
        if (duplicate(error) && await users.findOne({ email }, { projection: { _id: 1 } })) throw conflict();
        throw error;
      }
      await audit('signup', email, id);
      try { await issue(user, 'verify', send); }
      catch (error) {
        // The registration succeeded. Verification can request a fresh code.
        if (!(error instanceof AuthError)) throw error;
      }
    },

    resend: (input: unknown) => requestCode(input, 'verify'),
    forgot: (input: unknown) => requestCode(input, 'reset'),

    async verify(input: unknown) {
      const parsed = verification.safeParse(input);
      if (!parsed.success) throw invalidCode();
      const user = await consume(parsed.data.email, parsed.data.code, 'verify');
      const now = clock();
      const updated = await users.updateOne({ _id: user.id, emailVerifiedAt: null }, { $set: { emailVerifiedAt: now, updatedAt: now } });
      if (updated.modifiedCount !== 1) throw invalidCode();
      await audit('verify_email', user.email, user.id);
      await welcome(user);
    },

    async verifyReset(input: unknown) {
      const parsed = verification.safeParse(input);
      if (!parsed.success) throw invalidCode();
      const user = await consume(parsed.data.email, parsed.data.code, 'reset');
      const ticket = randomBytes(32).toString('base64url');
      const createdAt = clock();
      await resetTickets.insertOne({
        _id: digest('reset-ticket', ticket), userId: user.id, tokenVersion: user.tokenVersion,
        createdAt, expiresAt: new Date(createdAt.getTime() + 15 * MINUTE), usedAt: null,
      });
      return { ticket };
    },

    async reset(input: unknown) {
      const parsed = resetInput.safeParse(input);
      if (!parsed.success) throw invalidCode();
      const ticket = await resetTickets.findOneAndUpdate(
        { _id: digest('reset-ticket', parsed.data.ticket), usedAt: null, expiresAt: { $gt: clock() } },
        { $set: { usedAt: clock() } }, { returnDocument: 'after' },
      );
      if (!ticket) throw invalidCode();
      const passwordHash = await bcrypt.hash(parsed.data.password, 12);
      const result = await users.updateOne({ _id: ticket.userId, tokenVersion: ticket.tokenVersion }, {
        $set: { passwordHash, updatedAt: clock(), failedLoginCount: 0, lockedUntil: null }, $inc: { tokenVersion: 1 },
      });
      if (result.modifiedCount !== 1) throw invalidCode();
      const user = await users.findOne({ _id: ticket.userId });
      if (!user) throw invalidCode();
      await limits.deleteOne({ _id: digest('login', context.ip, user.email) });
      await audit('password_reset_success', user.email, user.id);
    },

    async login(input: unknown) {
      const parsed = credentials.safeParse(input);
      if (!parsed.success) throw invalidLogin();
      const { email, password } = parsed.data;
      const key = digest('login', context.ip, email);
      const now = clock();
      const lockId = digest('login-inflight', context.ip, email);
      const nonce = randomUUID();
      try {
        await cooldowns.updateOne({ _id: lockId, until: { $lte: now } }, {
          $set: { until: new Date(now.getTime() + MINUTE), nonce },
        }, { upsert: true });
      } catch (error) {
        if (duplicate(error)) throw new AuthError('Invalid email or password', 429, new Date(now.getTime() + 1000));
        throw error;
      }
      try {
      const existing = await limits.findOne({ _id: key });
      if (existing && existing.lockedUntil > now) throw new AuthError('Invalid email or password', 429, existing.lockedUntil);
      const user = await users.findOne({ email });
      const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
      // Only disclose the next step after proof of the password.
      if (matches && user && !user.emailVerifiedAt) {
        throw new AuthError('Email verification required', 403);
      }
      if (!matches || !user?.passwordHash || user.suspendedAt) {
        // Increment and set the lock together so simultaneous failures cannot lose a tier.
        const failure = await limits.findOneAndUpdate({ _id: key }, [
          { $set: { failedCount: { $add: [1, { $cond: [
            { $gte: ['$lastFailureAt', new Date(now.getTime() - 60 * MINUTE)] },
            { $cond: [{ $or: [{ $gte: ['$failedCount', 5] }, { $gt: ['$lastFailureAt', new Date(now.getTime() - 15 * MINUTE)] }] }, '$failedCount', 0] },
            0,
          ] }] }, lastFailureAt: now } },
          { $set: { lockedUntil: { $switch: { branches: [
            { case: { $gte: ['$failedCount', 8] }, then: new Date(now.getTime() + 60 * MINUTE) },
            { case: { $eq: ['$failedCount', 5] }, then: new Date(now.getTime() + 15 * MINUTE) },
          ], default: { $ifNull: ['$lockedUntil', now] } } } } },
        ], { upsert: true, returnDocument: 'after' });
        if (!failure) throw invalidLogin();
        const locked = failure.lockedUntil > now;
        if (user) await users.updateOne({ _id: user.id }, {
          $set: { failedLoginCount: failure.failedCount, lockedUntil: locked ? failure.lockedUntil : null, updatedAt: now },
        });
        await audit('login_fail', email, user?.id);
        if (locked) {
          await audit('account_locked', email, user?.id);
          throw new AuthError('Invalid email or password', 429, failure.lockedUntil);
        }
        throw invalidLogin();
      }
      const updated = await users.findOneAndUpdate({ _id: user.id, tokenVersion: user.tokenVersion, suspendedAt: null }, {
        $set: { lastLoginAt: now, updatedAt: now, failedLoginCount: 0, lockedUntil: null },
      }, { returnDocument: 'after' });
      if (!updated) throw invalidLogin();
      await limits.deleteOne({ _id: key });
      await audit('login_success', email, user.id);
      return publicUser(updated);
      } finally {
        await cooldowns.deleteOne({ _id: lockId, nonce });
      }
    },

    async googleStatus(id: string, tokenVersion: number) {
      const user = await users.findOne({ _id: id, tokenVersion, suspendedAt: null, emailVerifiedAt: { $ne: null } });
      if (!user) throw invalidLogin();
      return { linked: Boolean(user.googleSubject), hasPassword: Boolean(user.passwordHash) };
    },

    // The caller must have just reauthenticated the session via login().
    async beginGoogleLink(id: string, tokenVersion: number) {
      const ticket = randomBytes(32).toString('base64url');
      const result = await users.updateOne({
        _id: id, tokenVersion, suspendedAt: null, emailVerifiedAt: { $ne: null },
        passwordHash: { $type: 'string' }, googleSubject: { $exists: false },
      }, { $set: { googleLink: {
        hash: digest('google-link', ticket), expires: new Date(clock().getTime() + 5 * MINUTE), version: tokenVersion,
      } } });
      if (!result.matchedCount) throw invalidLogin();
      return ticket;
    },

    async unlinkGoogle(id: string, tokenVersion: number) {
      const removed = await users.findOneAndUpdate({
        _id: id, tokenVersion, suspendedAt: null, emailVerifiedAt: { $ne: null },
        passwordHash: { $type: 'string' }, googleSubject: { $exists: true },
      }, { $unset: { googleSubject: '', googleLink: '' }, $inc: { tokenVersion: 1 }, $set: { updatedAt: clock() } });
      if (!removed) throw invalidLogin();
      await audit('google_unlink', removed.email, id);
    },

    // Auth.js validates the OIDC response. Only the provider subject identifies a
    // returning account. Never persist OAuth tokens, photos or raw claims.
    async google(profile: unknown, providerId: string, link?: { id: string; tokenVersion: number; ticket: string }) {
      const identity = verifiedGoogleIdentity(profile, providerId);
      if (!identity) throw new GoogleRejection('google_identity_unverified');
      const { sub: googleSubject, email, name } = identity;
      const now = clock();
      const active = { suspendedAt: null, emailVerifiedAt: { $ne: null } };
      if (link) {
        const linked = await users.findOneAndUpdate({
          _id: link.id, ...active, email, tokenVersion: link.tokenVersion, googleSubject: { $exists: false },
          'googleLink.hash': digest('google-link', link.ticket), 'googleLink.expires': { $gt: now },
          'googleLink.version': link.tokenVersion,
        }, { $unset: { googleLink: '' }, $set: { googleSubject, updatedAt: now, lastLoginAt: now } },
        { returnDocument: 'after' }).catch((error: unknown) => {
          if (duplicate(error)) throw new GoogleRejection('google_identity_conflict', link.id);
          throw error;
        });
        if (!linked) {
          const current = await users.findOne({ _id: link.id }, { projection: { suspendedAt: 1, googleLink: 1 } });
          if (current?.suspendedAt) throw new GoogleRejection('account_suspended', link.id);
          if (current?.googleLink && current.googleLink.expires <= now) throw new GoogleRejection('google_link_expired', link.id);
          throw new GoogleRejection('google_link_invalid', link.id);
        }
        await audit('google_link', email, linked.id);
        return publicUser(linked);
      }
      const returning = () => users.findOneAndUpdate({ ...active, googleSubject, email },
        { $set: { lastLoginAt: now, updatedAt: now } }, { returnDocument: 'after' });
      let user = await returning();
      if (!user) {
        const id = randomUUID();
        const fresh: User = {
          id, _id: id, googleSubject, email, name, passwordHash: null, role: 'user', tokenVersion: 0,
          failedLoginCount: 0, emailVerifiedAt: now, lockedUntil: null, lastLoginAt: now, createdAt: now, updatedAt: now,
        };
        try {
          await users.insertOne(fresh);
          user = fresh;
        } catch (error) {
          if (!duplicate(error)) throw error;
          // Only a concurrent callback for the same verified identity may succeed.
          user = await returning();
          if (!user) {
            const existing = await users.findOne({ email }, { projection: { googleSubject: 1, suspendedAt: 1, emailVerifiedAt: 1 } });
            if (existing?.suspendedAt) throw new GoogleRejection('account_suspended', existing._id);
            if (existing && !existing.googleSubject) throw new GoogleRejection('google_link_required', existing._id);
            throw new GoogleRejection('google_identity_conflict');
          }
        }
        if (user === fresh) {
          await audit('signup', email, id);
          await welcome(fresh);
        }
      }
      await audit('login_success', email, user.id);
      return publicUser(user);
    },

    async session(id: string, tokenVersion: number) {
      const user = await users.findOne({ _id: id, tokenVersion, suspendedAt: null, emailVerifiedAt: { $ne: null } });
      return user ? publicUser(user) : null;
    },

    async logout(id: string, tokenVersion: number) {
      const user = await users.findOneAndUpdate({ _id: id, tokenVersion },
        { $inc: { tokenVersion: 1 }, $set: { updatedAt: clock() } });
      if (user) await audit('logout', user.email, id);
    },
  };
}
