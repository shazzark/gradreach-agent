import { deepSeekModel, useDeepSeek } from '../infrastructure/deepseek.ts';
import { MongoClient } from 'mongodb';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { usagePolicy } from '../infrastructure/usage.ts';
import { closeWebMongo, databaseReady } from '../infrastructure/web-mongo.ts';

function origin(value?: string) {
  try {
    const url = new URL(value ?? '');
    if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' &&
        !url.search && !url.hash && url.hostname.includes('.') && !url.hostname.endsWith('.invalid')) return url.origin;
  } catch { /* Return only the category, never the supplied URL. */ }
  return undefined;
}

type Config = Record<string, string | undefined>;

// This is a read-only operator check, never a build step or a deployment hook.
export function productionChecks(env: Config) {
  const failures: string[] = [];
  const warnings: string[] = [];
  if (env.NODE_ENV !== 'production') failures.push('production_mode');
  if (env.PORT && (!/^\d+$/.test(env.PORT) || +env.PORT < 1 || +env.PORT > 65535)) failures.push('port');
  for (const name of ['GRADREACH_DEV_BYPASS_AUTH', 'OUTREACH_SENDING_ENABLED', 'GRADREACH_DISCOVERY_SCHEDULER_ENABLED',
    'GRADREACH_ALLOW_DATA_RESET', 'RUN_MONGODB_INTEGRATION', 'MONGODB_TEST_URI']) {
    if (env[name] && (env[name] !== 'false' || name === 'MONGODB_TEST_URI')) failures.push(name);
  }
  if (env.PAYSTACK_TEST_SECRET_KEY || env.GRADREACH_PLUS_KOBO) failures.push('test_billing_enabled');
  const base = origin(env.AUTH_URL);
  if (!base || (env.NEXT_PUBLIC_SITE_URL && base !== origin(env.NEXT_PUBLIC_SITE_URL))) failures.push('https_origin');
  if (env.AUTH_TRUST_HOST !== 'true') failures.push('trusted_host');
  if (Buffer.byteLength(env.AUTH_SECRET?.trim() ?? '') < 32) failures.push('session_secret');
  try {
    const client = new MongoClient(env.MONGODB_URI ?? '');
    const db = env.MONGODB_DATABASE || client.options.dbName;
    if (!db.trim() || ['admin', 'local', 'config', 'test', 'gradreach_test'].includes(db.toLowerCase())) failures.push('database_selection');
    if (!client.options.tls || client.options.tlsAllowInvalidCertificates || client.options.tlsAllowInvalidHostnames) failures.push('database_tls');
  } catch { failures.push('database_uri'); }
  const sender = env.AUTH_MAIL_FROM?.trim() || env.EMAIL_FROM?.trim() || '';
  const display = sender.match(/^[^<>]+\s*<([^<>\s]+)>$/);
  if (/[\r\n]/.test(sender) || !z.email().safeParse(display ? display[1] : sender).success) failures.push('mail_sender');
  if (!env.RESEND_API_KEY || /\s/.test(env.RESEND_API_KEY)) failures.push('mail_key');
  let deepSeek: boolean;
  try { deepSeek = useDeepSeek(env); }
  catch { return { failures:[...failures,'ai_provider'], warnings }; }
  const model = deepSeek ? deepSeekModel(env) : env.GEMINI_SEARCH_MODEL?.trim() || 'gemini-3.5-flash';
  if (deepSeek) {
    if (!env.DEEPSEEK_API_KEY?.trim() || !/^deepseek-[a-z0-9.-]{1,90}$/.test(model)) failures.push('deepseek');
    if (!env.SEARCH_PROVIDER_API_KEY?.trim()) failures.push('brave_search');
  } else if (!env.GEMINI_SEARCH_API_KEY?.trim() || !/^gemini-[a-z0-9.-]{1,93}$/.test(model)) failures.push('gemini_search');
  try {
    const policy = usagePolicy(env.GRADREACH_USAGE_POLICY);
    if (!policy) warnings.push('spending_limit_unconfigured');
    else if (policy.model !== model) failures.push('usage_model_mismatch');
  } catch { failures.push('usage_configuration'); }
  if (!env.GRADREACH_OWNER_ACCOUNT_ID) warnings.push('owner_dashboard_disabled');
  else if (!z.uuid().safeParse(env.GRADREACH_OWNER_ACCOUNT_ID).success) failures.push('owner_account');
  return { failures, warnings };
}

export async function runPreflight(env: Config, ping?: () => Promise<boolean>) {
  const { failures, warnings } = productionChecks(env);
  let database: 'skipped' | 'passed' | 'failed' = 'skipped';
  if (ping && failures.length === 0) {
    try { database = await ping() ? 'passed' : 'failed'; }
    catch { database = 'failed'; }
    if (database === 'failed') failures.push('database_ping');
  }
  return { ok: failures.length === 0, failures, warnings, database };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || args.length === 1 && args[0] !== '--ping') throw new Error();
    const result = await runPreflight(process.env, args.length ? () => databaseReady() : undefined);
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode = 1;
    await closeWebMongo();
  } catch {
    console.error('Preflight failed. Only --ping is supported. Check the production configuration.');
    process.exitCode = 1;
  }
}
