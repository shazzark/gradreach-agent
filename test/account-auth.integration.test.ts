import assert from 'node:assert/strict';
import test from 'node:test';
import { MongoClient } from 'mongodb';
import { register } from 'node:module';
import { NextRequest } from 'next/server.js';
import { getToken } from 'next-auth/jwt';
import { createAccountAuth, AuthError, googleFailure } from '../src/application/account-auth.ts';

// This suite runs only against an explicitly named empty local disposable database.
test('accounts verify, rate limit, reset and revoke sessions without exposing tokens', {
  skip: process.env.RUN_ACCOUNT_INTEGRATION !== 'true' && 'Requires a fresh disposable local MongoDB',
  timeout: 120_000,
}, async (t) => {
  const originalSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = 'integration-test-secret-at-least-32-bytes';
  t.after(() => { if (originalSecret === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = originalSecret; });
  const uri = process.env.MONGODB_TEST_URI ?? '';
  if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/gradreach_test$/.test(uri)) throw new Error('Expected disposable local gradreach_test');
  const client = new MongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 5000 });
  await client.connect();
  t.after(async () => { await client.close(); });
  const db = client.db();
  const hello = await db.admin().command({ hello: 1 });
  assert.ok(!hello.setName && !hello.msg);
  assert.deepEqual(await db.listCollections().toArray(), []);
  // Keep TTL indexes from deleting fixtures because a hard-coded clock is in the past.
  let now = new Date();
  const delivered: Array<{email:string; code:string; purpose:string}> = [];
  const welcomed: Array<{email:string; userId:string}> = [];
  const auth = await createAccountAuth(db, { ip: '192.0.2.1', userAgent: 'test-browser' },
    async (email, code, purpose) => { delivered.push({ email, code, purpose }); }, () => now,
    async (email, userId) => { welcomed.push({ email, userId }); });
  const email = 'person@example.test';
  const pass = 'Strongpass123';
  const unavailableMail = await createAccountAuth(db, { ip: '192.0.2.9', userAgent: 'test-browser' },
    async () => { throw new Error('synthetic mail outage'); }, () => now);
  await unavailableMail.signup({ name: 'Mail Failure', email: 'outage@example.test', password: pass });
  await auth.signup({ name:'Example Person', email, password: pass });
  const duplicateSignup = () => auth.signup({ name: 'Changed', email: ' PERSON@example.test ', password: 'Changedpassword123' });
  await assert.rejects(duplicateSignup(), (error: unknown) => error instanceof AuthError && error.status === 409);
  await assert.rejects(duplicateSignup(), (error: unknown) => error instanceof AuthError && error.status === 429);
  assert.equal(await db.collection('users').countDocuments({ email }), 1);
  assert.equal(delivered.length, 1);
  assert.match(delivered[0]!.code, /^\d{6}$/);
  const stored = await db.collection('email_verification_tokens').findOne({});
  assert.ok(!JSON.stringify(stored).includes(delivered[0]!.code));
  for (const candidate of [email, 'unknown@example.test']) {
    await assert.rejects(auth.login({email: candidate, password: 'wrong123'}),
      (error: unknown) => error instanceof AuthError && error.status === 401 && error.message === 'Invalid email or password');
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    await assert.rejects(auth.login({email, password: pass}),
      (error: unknown) => error instanceof AuthError && error.status === 403);
  }
  await auth.verify({ email, code: delivered[0]!.code });
  await assert.rejects(auth.verify({ email, code: delivered[0]!.code }), /Invalid or expired/);
  assert.equal(welcomed.length, 1);
  assert.equal(welcomed[0]!.email, email);
  const user = await auth.login({ email: '  PERSON@EXAMPLE.TEST ', password: pass });
  assert.ok(await auth.session(user.id, user.tokenVersion));

  const parallel = await createAccountAuth(db, { ip: '192.0.2.44', userAgent: 'test-browser' },
    async () => {}, () => now);
  const simultaneous = await Promise.allSettled(Array.from({ length: 10 }, () => parallel.login({ email, password: 'wrong123' })));
  const failures = simultaneous.map((result) => result.status === 'rejected' ? result.reason : undefined);
  assert.equal(failures.filter((error) => error instanceof AuthError && error.status === 401).length, 1);
  assert.equal(failures.filter((error) => error instanceof AuthError && error.status === 429).length, 9);

  for (let i = 0; i < 4; i++) {
    await assert.rejects(auth.login({ email, password: 'wrong123' }), (error: unknown) => error instanceof AuthError && error.status === 401);
  }
  await assert.rejects(auth.login({ email, password: 'wrong123' }), (error: unknown) => error instanceof AuthError && error.status === 429 && !!error.lockedUntil);
  await assert.rejects(auth.login({ email, password: pass }), (error: unknown) => error instanceof AuthError && error.status === 429);
  now = new Date(now.getTime() + 16 * 60_000);
  for (let i = 0; i < 2; i++) {
    await assert.rejects(auth.login({ email, password: 'wrong123' }), (error: unknown) => error instanceof AuthError && error.status === 401);
  }
  await assert.rejects(auth.login({ email, password: 'wrong123' }), (error: unknown) => error instanceof AuthError && error.status === 429 && !!error.lockedUntil && error.lockedUntil.getTime() - now.getTime() === 60 * 60_000);
  await assert.rejects(duplicateSignup(), (error: unknown) => error instanceof AuthError && error.status === 409);
  await auth.forgot({ email });
  assert.equal(delivered.length, 2);
  assert.equal(delivered[1]!.purpose, 'reset');
  const { ticket } = await auth.verifyReset({ email, code: delivered[1]!.code });
  const ticketStored = await db.collection('password_reset_tickets').findOne({});
  assert.ok(!JSON.stringify(ticketStored).includes(ticket));
  await auth.reset({ ticket, password: 'Newpassword123' });
  assert.equal(await auth.session(user.id, user.tokenVersion), null);
  await assert.rejects(auth.verifyReset({ email, code: delivered[1]!.code }), /Invalid or expired/);
  await assert.rejects(auth.reset({ ticket, password: 'Newpassword123' }), /Invalid or expired/);
  const next = await auth.login({ email, password: 'Newpassword123' });
  await auth.logout(next.id, next.tokenVersion);
  assert.equal(await auth.session(next.id, next.tokenVersion), null);

  // A different account exhausts its five guesses, then requests a fresh code
  // after the cooldown. A consumed code cannot succeed in a concurrent replay.
  const second = await createAccountAuth(db, { ip: '192.0.2.2', userAgent: 'test-browser' },
    async (address, code, purpose) => { delivered.push({ email: address, code, purpose }); }, () => now);
  const secondEmail = 'second@example.test';
  await second.signup({ name: 'Second Person', email: secondEmail, password: pass });
  const originalCode = delivered.at(-1)!.code;
  const wrongCode = originalCode === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i++) await assert.rejects(second.verify({ email: secondEmail, code: wrongCode }), /Invalid or expired/);
  await assert.rejects(second.verify({ email: secondEmail, code: originalCode }), /Invalid or expired/);
  const deliveryCount = delivered.length;
  await second.resend({ email: secondEmail });
  assert.equal(delivered.length, deliveryCount);
  now = new Date(now.getTime() + 61_000);
  await second.resend({ email: secondEmail });
  assert.equal(delivered.length, deliveryCount + 1);
  const attempts = await Promise.allSettled([
    second.verify({ email: secondEmail, code: delivered.at(-1)!.code }),
    second.verify({ email: secondEmail, code: delivered.at(-1)!.code }),
  ]);
  assert.equal(attempts.filter((attempt) => attempt.status === 'fulfilled').length, 1);
  assert.equal(attempts.filter((attempt) => attempt.status === 'rejected').length, 1);

  const expiringAddress = 'expiring@example.test';
  const expiringAccount = await createAccountAuth(db, { ip: '192.0.2.3', userAgent: 'test-browser' },
    async (address, code, purpose) => { delivered.push({ email: address, code, purpose }); }, () => now);
  await expiringAccount.signup({ name: 'Expiring Person', email: expiringAddress, password: pass });
  const expiredCode = delivered.at(-1)!.code;
  now = new Date(now.getTime() + 16 * 60_000);
  await assert.rejects(expiringAccount.verify({ email: expiringAddress, code: expiredCode }), /Invalid or expired/);
  await expiringAccount.resend({ email: expiringAddress });
  assert.equal(delivered.at(-1)!.purpose, 'verify');
  await expiringAccount.verify({ email: expiringAddress, code: delivered.at(-1)!.code });
  const expiringUser = await expiringAccount.login({ email: expiringAddress, password: pass });
  assert.equal(await expiringAccount.session(expiringUser.id, expiringUser.tokenVersion + 1), null);
  assert.equal(await expiringAccount.session(user.id, user.tokenVersion), null);


  await second.forgot({ email: secondEmail });
  const expiring = await second.verifyReset({ email: secondEmail, code: delivered.at(-1)!.code });
  now = new Date(now.getTime() + 16 * 60_000);
  await assert.rejects(second.reset({ ticket: expiring.ticket, password: 'Newpassword123' }), /Invalid or expired/);

  // Exercise the real route and Auth.js token format using the same disposable
  // database. Native ESM requires Next.js extensions and the server-only marker
  // is supplied by Next's bundler during normal server execution.
  register('data:text/javascript,' + encodeURIComponent(`
    export function resolve(specifier, context, next) {
      if (specifier === 'server-only') return { url: 'data:text/javascript,export%20%7B%7D', shortCircuit: true };
      if (['next/server', 'next/headers', 'next/navigation'].includes(specifier)) specifier += '.js';
      return next(specifier, context);
    }
  `));
  const saved = { uri: process.env.MONGODB_URI, database: process.env.MONGODB_DATABASE, origin: process.env.AUTH_URL, proxy: process.env.AUTH_TRUST_PROXY, trust: process.env.AUTH_TRUST_HOST };
  process.env.MONGODB_URI = uri;
  delete process.env.MONGODB_DATABASE;
  process.env.AUTH_URL = 'http://localhost:3000';
  process.env.AUTH_TRUST_HOST = 'true';
  delete process.env.AUTH_TRUST_PROXY;
  t.after(() => {
    for (const [name, value] of Object.entries({ MONGODB_URI: saved.uri, MONGODB_DATABASE: saved.database, AUTH_URL: saved.origin, AUTH_TRUST_PROXY: saved.proxy, AUTH_TRUST_HOST: saved.trust })) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });
  const { POST } = await import('../app/api/account/login/route.ts');
  const { closeAccountClient } = await import('../src/web/account-service.ts');
  t.after(closeAccountClient);
  function loginRequest(password: string, origin = 'http://localhost:3000') {
    return new NextRequest('http://localhost:3000/api/account/login', {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: secondEmail, password }),
    });
  }
  assert.equal((await POST(loginRequest(pass, 'https://attacker.example'))).status, 403);
  const oversized = new NextRequest('http://localhost:3000/api/account/login', {
    method: 'POST', headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
    body: 'x'.repeat(5000),
  });
  assert.equal(oversized.headers.has('content-length'), false);
  assert.equal((await POST(oversized)).status, 401);
  const loggedIn = await POST(loginRequest(pass));
  assert.equal(loggedIn.status, 200);
  const cookie = loggedIn.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=lax/i);
  const token = await getToken({ req: { headers: { cookie } }, secret: process.env.AUTH_SECRET!, secureCookie: false });
  assert.ok(typeof token?.accountId === 'string' && typeof token.tokenVersion === 'number');
  assert.ok(await second.session(token.accountId, token.tokenVersion));
  const { handlers } = await import('../auth.ts');
  async function currentSession() {
    const request = new NextRequest('http://localhost:3000/api/auth/session', { headers: { cookie } });
    const get = handlers.GET as unknown as (req: NextRequest) => Promise<Response>;
    const response = await get(request);
    assert.equal(response.status, 200);
    return response.json();
  }
  const liveSession = await currentSession();
  assert.equal(liveSession.user.id, token.accountId);
  for (let i = 0; i < 4; i++) assert.equal((await POST(loginRequest('wrong123'))).status, 401);
  const blocked = await POST(loginRequest('wrong123'));
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  const blockedBody = await blocked.json();
  assert.equal(blockedBody.error, 'Invalid email or password');
  assert.ok(blockedBody.lockedUntil);
  await second.logout(token.accountId, token.tokenVersion);
  assert.equal(await second.session(token.accountId, token.tokenVersion), null);
  assert.deepEqual(await currentSession(), null);

  // Exercise the real mail adapter with a mocked provider through verification,
  // welcome, and password recovery; no external email is sent.
  const savedFetch = globalThis.fetch;
  const savedMail = { key: process.env.RESEND_API_KEY, from: process.env.AUTH_MAIL_FROM, fallback: process.env.EMAIL_FROM };
  t.after(() => {
    globalThis.fetch = savedFetch;
    for (const [name, value] of Object.entries({ RESEND_API_KEY: savedMail.key, AUTH_MAIL_FROM: savedMail.from, EMAIL_FROM: savedMail.fallback })) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  });
  process.env.RESEND_API_KEY = 'integration-test-key';
  process.env.AUTH_MAIL_FROM = 'sender@example.test';
  delete process.env.EMAIL_FROM;
  const mailRequests: Array<{ body: { text: string; subject: string }; key: string | null }> = [];
  globalThis.fetch = async (_url, options) => {
    mailRequests.push({ body: JSON.parse(String(options?.body)), key: new Headers(options?.headers).get('Idempotency-Key') });
    return new Response('{}', { status: 200 });
  };
  const mailed = await createAccountAuth(db, { ip: '192.0.2.99', userAgent: 'test-browser' }, undefined, () => now);
  const mailedEmail = 'mailer@example.test';
  await mailed.signup({ name: 'Mailer Test', email: mailedEmail, password: pass });
  const verificationCode = mailRequests[0]?.body.text.match(/\b\d{6}\b/)?.[0];
  assert.ok(verificationCode);
  const pending = await POST(new NextRequest('http://localhost:3000/api/account/login', {
    method: 'POST', headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
    body: JSON.stringify({ email: mailedEmail, password: pass }),
  }));
  assert.equal(pending.status, 403);
  assert.equal(pending.headers.has('set-cookie'), false);
  assert.deepEqual(await pending.json(), { error: 'verification_required' });
  await mailed.verify({ email: mailedEmail, code: verificationCode });
  await assert.rejects(mailed.verify({ email: mailedEmail, code: verificationCode }), /Invalid or expired/);
  assert.equal(mailRequests.filter((request) => request.body.subject === 'Welcome to GradReach').length, 1);
  assert.match(mailRequests[1]?.key ?? '', /^gradreach-welcome\//);
  await mailed.forgot({ email: mailedEmail });
  await mailed.forgot({ email: mailedEmail });
  assert.equal(mailRequests.length, 3, 'repeat reset requests must respect the cooldown');
  const resetCode = mailRequests[2]?.body.text.match(/\b\d{6}\b/)?.[0];
  assert.ok(resetCode);
  const resetTicket = await mailed.verifyReset({ email: mailedEmail, code: resetCode });
  await assert.rejects(mailed.reset({ ticket: resetTicket.ticket, password: 'short' }), /Invalid or expired/);
  await mailed.reset({ ticket: resetTicket.ticket, password: 'Newpassword123' });
  assert.ok(await mailed.login({ email: mailedEmail, password: 'Newpassword123' }));

  await t.test('Google registration, explicit linking, session revocation and suspension', async () => {
    const identity = { email: 'google@example.test', sub: 'test-subject', email_verified: true, role: 'admin' };
    const welcomeBefore = welcomed.length;
    const [first, repeat] = await Promise.all([auth.google(identity, identity.sub), auth.google(identity, identity.sub)]);
    assert.equal(first.id, repeat.id);
    assert.equal(first.role, 'user');
    assert.equal(welcomed.length, welcomeBefore + 1);
    assert.ok(await auth.session(first.id, first.tokenVersion));
    await assert.rejects(auth.unlinkGoogle(first.id, first.tokenVersion));
    await assert.rejects(auth.google({ ...identity, email: mailedEmail }, identity.sub));
    const linkedIdentity = { ...identity, sub: 'other-subject', email: mailedEmail };
    await assert.rejects(auth.google(linkedIdentity, linkedIdentity.sub), (e: unknown) => googleFailure(e) === 'google_link_required');
    await assert.rejects(auth.google({ ...linkedIdentity, email_verified: false }, linkedIdentity.sub),
      (e: unknown) => googleFailure(e) === 'google_identity_unverified');
    const { id, tokenVersion } = await mailed.login({ email: mailedEmail, password: 'Newpassword123' });
    const link = { id, tokenVersion, ticket: await mailed.beginGoogleLink(id, tokenVersion) };
    await assert.rejects(mailed.google(identity, identity.sub, link));
    now = new Date(now.getTime() + 301_000);
    await assert.rejects(mailed.google(linkedIdentity, linkedIdentity.sub, link),
      (e: unknown) => googleFailure(e) === 'google_link_expired');
    link.ticket = await mailed.beginGoogleLink(id, tokenVersion);
    assert.equal((await mailed.google(linkedIdentity, linkedIdentity.sub, link)).id, id);
    await assert.rejects(mailed.google(linkedIdentity, linkedIdentity.sub, link));
    assert.equal((await mailed.google(linkedIdentity, linkedIdentity.sub)).id, id);
    await db.collection('users').updateOne({ email: mailedEmail }, { $set: { suspendedAt: now } });
    assert.equal(await mailed.session(id, tokenVersion), null);
    await assert.rejects(mailed.login({ email: mailedEmail, password: 'Newpassword123' }));
    await assert.rejects(mailed.google(linkedIdentity, linkedIdentity.sub),
      (e: unknown) => googleFailure(e) === 'account_suspended');
    await db.collection('users').updateOne({ email: mailedEmail }, { $unset: { suspendedAt: '' } });
    await mailed.unlinkGoogle(id, tokenVersion);
    assert.equal(await mailed.session(id, tokenVersion), null);
    await assert.rejects(mailed.google(linkedIdentity, linkedIdentity.sub));
  });

  const monitor = await db.collection('monitor_events').find().toArray();
  assert.ok(monitor.some(event => event.reason === 'account_locked' && event.category === 'security'));
  assert.ok(monitor.some(event => event.category === 'mail' && event.status === 'success'));
  assert.ok(!JSON.stringify(monitor).includes(email));
  const audit = await db.collection('auth_audit_logs').find().toArray();
  assert.ok(audit.some((event) => event.action === 'account_locked'));
  assert.ok(audit.some((event) => event.action === 'password_reset_success'));
  assert.ok(!JSON.stringify(audit).includes(email));
});

test('account service fails closed with a missing or short shared secret', async (t) => {
  const previous = process.env.AUTH_SECRET;
  t.after(() => { if (previous === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = previous; });
  for (const secret of ['', 'too-short']) {
    process.env.AUTH_SECRET = secret;
    await assert.rejects(createAccountAuth({} as never, { ip: 'test', userAgent: 'test' }),
      (error: unknown) => error instanceof AuthError && error.status === 503);
  }
});
