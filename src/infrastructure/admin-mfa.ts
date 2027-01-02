import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Db } from 'mongodb';

export type Actor = { id: string; tokenVersion: number; loginNonce?: string };
type Factor = {
  _id: string; version: string; secret: string; lastStep: number;
  recovery: string[]; activatedAt: Date;
};
type Attempts = { _id: string; since: Date; count: number };
export const proofSeconds = 30 * 60;
const windowMs = 5 * 60_000;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function mfaKey(value = process.env.GRADREACH_ADMIN_MFA_KEY) {
  return value && /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value, 'hex') : undefined;
}

// Authenticator apps use RFC 4648 base32 without padding.
export function base32(bytes: Buffer) {
  let result = '', bits = 0, buffer = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += alphabet[(buffer >>> bits) & 31];
    }
  }
  if (bits) result += alphabet[(buffer << (5 - bits)) & 31];
  return result;
}

// RFC 6238 default profile for Google Authenticator.
export function totp(secret: Buffer, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', secret).update(counter).digest();
  const value = digest.readUInt32BE(digest[19]! & 15) & 0x7fffffff;
  return (value % 1_000_000).toString().padStart(6, '0');
}

function stepFor(seed: Buffer, code: string, now: number) {
  if (!/^\d{6}$/.test(code)) return -1;
  const step = Math.floor(now / 30_000);
  return [step, step - 1, step + 1].find(n => timingSafeEqual(Buffer.from(totp(seed, n)), Buffer.from(code))) ?? -1;
}

function seal(key: Buffer, scope: string, value: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(scope));
  return Buffer.concat([iv, cipher.update(value), cipher.final(), cipher.getAuthTag()]).toString('base64url');
}

function unseal(key: Buffer, scope: string, value: string) {
  try {
    const data = Buffer.from(value, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    decipher.setAAD(Buffer.from(scope));
    decipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]);
  } catch { return undefined; }
}

const digest = (code: string) => createHash('sha256').update(code).digest('hex');

export function adminFactor(db: Db, actor: Actor, key: Buffer, version: string | null, now = Date.now()) {
  if (!actor.loginNonce) throw new Error('Sign in again');
  const factors = db.collection<Factor>('admin_factors');
  const attempts = db.collection<Attempts>('admin_factor_attempts');
  const id = actor.id;
  const scope = [id, actor.tokenVersion, actor.loginNonce].join(':');
  const proof = (revision: string) => seal(key, 'proof:' + scope + ':' + revision, Buffer.from(String(now + proofSeconds * 1000)));
  return {
    valid(cookie?: string) {
      if (!cookie || !version) return false;
      return Number(unseal(key, 'proof:' + scope + ':' + version, cookie)?.toString()) > now;
    },
    async reserve() {
      // A single shared window across sessions, instances, recovery and enrollment attempts.
      const since = new Date(now - windowMs);
      const reset = { $lte: [{ $ifNull: ['$since', new Date(0)] }, since] };
      const result = await attempts.findOneAndUpdate({ _id: id }, [{ $set: {
        since: { $cond: [reset, new Date(now), '$since'] },
        count: { $cond: [reset, 1, { $add: ['$count', 1] }] },
      } }], { upsert: true, returnDocument: 'after' });
      return !!result && result.count <= 6;
    },
    begin() {
      const seed = randomBytes(20);
      const time = Buffer.alloc(8);
      time.writeBigInt64BE(BigInt(now + windowMs));
      return { secret: base32(seed), ticket: seal(key, 'setup:' + scope + ':' + version, Buffer.concat([time, seed])) };
    },
    async confirm(ticket: string, code: string) {
      const data = unseal(key, 'setup:' + scope + ':' + version, ticket);
      if (!data || data.length !== 28 || Number(data.readBigInt64BE()) <= now) return;
      const seed = data.subarray(8);
      const lastStep = stepFor(seed, code, now);
      if (lastStep < 0) return;
      const revision = randomBytes(16).toString('hex');
      const codes = Array.from({ length: 8 }, () => randomBytes(16).toString('hex'));
      const factor = { _id: id, version: revision, lastStep, recovery: codes.map(digest), activatedAt: new Date(now),
        secret: seal(key, 'factor:' + id + ':' + revision, seed) };
      if (version) {
        const result = await factors.replaceOne({ _id: id, version }, factor);
        if (!result.modifiedCount) return;
      } else {
        await factors.insertOne(factor);
      }
      return { cookie: proof(revision), codes };
    },
    async check(code: string) {
      if (!version) return;
      const match = { _id: id, version };
      if (/^[0-9a-f]{32}$/.test(code)) {
        const hash = digest(code);
        const result = await factors.updateOne({ ...match, recovery: hash }, { $pull: { recovery: hash } });
        if (result.modifiedCount === 1) return proof(version);
        return;
      }
      const factor = await factors.findOne(match);
      const seed = factor && unseal(key, 'factor:' + id + ':' + version, factor.secret);
      if (!seed) return;
      const step = stepFor(seed, code, now);
      if (step < 0) return;
      const result = await factors.updateOne({ ...match, lastStep: { $lt: step } }, { $set: { lastStep: step } });
      if (result.modifiedCount === 1) return proof(version);
    },
  };
}

export async function factorVersion(db: Db, id: string) {
  const factor = await db.collection<Factor>('admin_factors').findOne({ _id: id }, { projection: { version: 1 } });
  if (!factor) return null;
  if (!factor.version) throw new Error('Invalid MFA record');
  return factor.version;
}
