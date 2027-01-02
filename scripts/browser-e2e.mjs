import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_BROWSER_TEST_URI ?? '';
assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:\d+\/gradreach_browser_test$/,
  'Use a disposable loopback gradreach_browser_test database');
const client = new MongoClient(uri, { directConnection: true, serverSelectionTimeoutMS: 5000 });
await client.connect();
const db = client.db();
const hello = await db.admin().command({ hello: 1 });
assert.ok(!hello.setName && !hello.msg, 'Browser tests require a standalone MongoDB');
assert.equal((await db.listCollections().toArray()).length, 0, 'Browser database must start empty');

const owner = randomUUID();
const mailbox = await mkdtemp(join(tmpdir(), 'gradreach-mail-'));
const port = 40000 + Math.floor(Math.random() * 18000);
const base = `http://localhost:${port}`;
const cwd = resolve('.');
const cleanEnv = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ComSpec']
  .filter(key => process.env[key]).map(key => [key, process.env[key]]));
const server = spawn(process.execPath, ['--import', pathToFileURL(resolve('scripts/mock-account-mail.mjs')).href,
  resolve('dist/interfaces/web-server.js')], { cwd, env: {
    ...cleanEnv, NODE_ENV: 'production', PORT: String(port), AUTH_URL: base, NEXTAUTH_URL: base,
    GRADREACH_OWNER_ACCOUNT_ID: owner, GRADREACH_ALERTS_ENABLED: 'false',
    AUTH_GOOGLE_ID: 'fixture-client', AUTH_GOOGLE_SECRET: 'fixture-secret',
    AUTH_TRUST_HOST: 'true', AUTH_SECRET: randomBytes(48).toString('hex'),
    MONGODB_URI: uri, MONGODB_DATABASE: 'gradreach_browser_test',
    RESEND_API_KEY: 'synthetic-browser-fixture', AUTH_MAIL_FROM: 'GradReach Test <test@example.test>',
    GRADREACH_E2E_MAIL_DIR: mailbox, DEEPSEEK_API_KEY: '', SEARCH_PROVIDER_API_KEY: '', GRADREACH_AI_PROVIDER: '', GEMINI_SEARCH_API_KEY: '', LLM_PROVIDER_API_KEY: '',
    PAYSTACK_TEST_SECRET_KEY: '', OUTREACH_SENDING_ENABLED: 'false',
    GRADREACH_DISCOVERY_SCHEDULER_ENABLED: 'false', GRADREACH_DEV_BYPASS_AUTH: 'false',
  }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
let startupOutput = '';
for (const stream of [server.stdout, server.stderr]) {
  stream?.on('data', chunk => { startupOutput = (startupOutput + String(chunk)).slice(-4000); });
}
let browser;
let passed = 0;
let currentStep = 'startup';
const check = (label) => { passed++; process.stdout.write(`PASS ${label}\n`); };
const stage = (label) => { currentStep = label; process.stdout.write(`STEP ${label}\n`); };
async function fixtureCode(email, subject) {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const lines = (await readFile(join(mailbox, 'codes.jsonl'), 'utf8')).trim().split('\n');
      const code = lines.map(line => JSON.parse(line)).findLast(mail => mail.to === email && mail.subject?.includes(subject))?.code;
      if (code) return code;
    } catch { /* Mail fixture has not written yet. */ }
    await delay(500);
  }
  throw new Error(`No fixture ${subject} code`);
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 90; attempt++) {
    if (server.exitCode !== null) throw new Error(`Compiled server exited before health check:\n${startupOutput}`);
    try { const response = await fetch(base + '/api/health'); if (response.ok) { ready = true; break; } } catch { /* Startup is still in progress. */ }
    await delay(1000);
  }
  assert.ok(ready, 'Compiled server health check timed out');
  check('compiled server and MongoDB health');
  browser = await chromium.launch({ headless: true,
    ...(process.env.GRADREACH_TEST_CHROMIUM ? { executablePath: process.env.GRADREACH_TEST_CHROMIUM } : {}),
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.__gradreachMetrics = { lcp: null, cls: 0 };
    new PerformanceObserver(list => {
      const entries = list.getEntries();
      window.__gradreachMetrics.lcp = entries.at(-1)?.startTime ?? null;
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.__gradreachMetrics.cls += entry.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto(base + '/workspace');
  await page.waitForURL(/\/login|\/sign-in/);
  check('protected workspace redirects anonymous visitors');
  for (const path of ['/', '/privacy', '/terms', '/signup', '/verify-email', '/login', '/sign-in',
    '/forgot-password', '/reset-password', '/recovery/offline', '/404']) {
    const response = await page.goto(base + path);
    assert.ok(response?.status() < 500, `${path} failed`);
  }
  check('public and account pages render');
  await db.collection('users').insertOne({_id:owner,id:owner,email:'google@example.test',name:'Example',
    googleSubject:'123456789012345',createdAt:new Date(),emailVerifiedAt:new Date(),tokenVersion:0,role:'user',passwordHash:null});
  stage('Google consent redirect');
  await page.route('https://consent.example.test/**', route => route.fulfill({ body: 'Test consent screen' }));
  await page.goto(base + '/login');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  await page.waitForURL('https://consent.example.test/**');
  const consent = new URL(page.url()).searchParams;
  assert.equal(consent.get('redirect_uri'), base + '/api/auth/callback/google');
  assert.equal(consent.get('scope'), 'openid email profile');
  assert.ok(consent.has('nonce') && consent.has('state') && consent.has('code_challenge'));
  check('Google OAuth request uses the local callback, identity scopes, state, nonce and PKCE');
  const callback = new URL(consent.get('redirect_uri'));
  callback.searchParams.set('state', consent.get('state'));
  callback.searchParams.set('code', consent.get('nonce'));
  await page.goto(callback.href);
  assert.equal(new URL(page.url()).pathname, '/workspace', startupOutput.match(/auth_provider_failed category=\w+/)?.[0] ?? 'OAuth callback failed');
  stage('owner analytics');
  const originalSize=page.viewportSize();
  await page.setViewportSize({width:1920,height:1080});
  const incidentId=randomUUID();
  await db.collection('monitor_incidents').insertOne({_id:incidentId,category:'gemini',action:'search',reason:'quota',
    openedAt:new Date(),lastAt:new Date(),status:'open',occurrences:4,affected:3,critical:false});
  for (const view of ['', '/users/'+owner,'/requests','/reports','/mfa','/alerts','/incidents','/ai/requests','/system/database']) {
    const response=await page.goto(base+'/admin'+view);
    assert.equal(response.status(),200,view);
    assert.equal(new URL(page.url()).pathname,'/admin'+view);
    await page.locator('h1').filter({hasNotText:'Loading'}).first().waitFor();
    assert.equal(await page.locator('[aria-label="Owner tools"]').count(),0);
    if(view==='/ai/requests'){
      for(const width of [1920,320]){
        await page.setViewportSize({width,height:850});
        const filters=page.locator('summary').filter({hasText:/^Filters/});
        const status=page.locator('select[name=status]');
        await filters.waitFor();
        assert.equal(await status.isVisible(),false);
        await filters.click();
        await status.waitFor();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await filters.click();
      }
      await page.locator('summary').filter({hasText:/^Filters/}).click();
      await page.locator('select[name=order]').selectOption('duration');
      await page.getByRole('button',{name:'Apply filters'}).click();
      await page.waitForURL('**/admin/ai/requests?order=duration');
      await page.setViewportSize({width:1920,height:1080});
      check('admin filters collapse, fit mobile and submit only selected values');
    }
    if(view==='/reports') {
      await page.setExtraHTTPHeaders({'X-Forwarded-Proto':'https'});
      await page.getByRole('button',{name:'Save snapshot'}).click();
      await page.waitForURL(/saved=/);
      await page.setExtraHTTPHeaders({});
      assert.ok(!startupOutput.includes("ERR_SSL_WRONG_VERSION_NUMBER"));
    }
    if(view==='') {
      await page.getByRole('link',{name:/Discovery runs.*updated this month/}).waitFor();
      await page.screenshot({path:'test-results/monitor-overview.png'});
      await page.getByText('Reports, logs and security',{exact:true}).click();
      await page.locator('a[href="/admin/reports"]').first().waitFor();
    }
    if(view==='/incidents'){
      await page.getByRole('link',{name:'Inspect →'}).first().click();
      await page.getByRole('button',{name:'Acknowledge'}).click();
      await page.getByText(/Warning · acknowledged/).waitFor();
      await page.getByRole('button',{name:'Mark resolved'}).click();
      await page.getByText(/Warning · resolved/).waitFor();
      assert.equal((await db.collection('monitor_incidents').findOne({_id:incidentId})).status,'resolved');
      check('owner can acknowledge and resolve a recorded incident');
    }
    if(view==='/requests'){
      await page.getByRole('link',{name:'Inspect →'}).first().click();
      await page.getByText('Request timeline',{exact:true}).waitFor();
    }
  }
  await page.setViewportSize(originalSize);
  check('authenticated owner dashboard, account, request detail, reports and monitoring settings');
  await page.goto(base+'/workspace');
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/login/);
  assert.equal(await page.locator('a[href="/verify-email"]').count(), 0);
  await page.screenshot({ path: 'test-results/login-desktop.png' });
  check('synthetic Google callback creates an authenticated workspace session');
  stage('account signup');
  const email = 'browser-one@example.test';
  const password = 'SyntheticPass123';
  await page.goto(base + '/signup');
  await page.setViewportSize({ width: 320, height: 680 });
  await page.getByRole('button', { name: 'Sign up with Google' }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: 'test-results/signup-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByLabel('Name', { exact: true }).fill('Browser One');
  await page.getByLabel('Email address').fill(email);
  await page.locator('input[name="password"]').fill(password);
  const firstSignupAt = Date.now();
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(/\/verify-email/);
  const code = await fixtureCode(email, 'Verify');
  assert.match(code ?? '', /^\d{6}$/, 'No fixture verification code');
  await page.getByLabel('Six-digit code').fill('000000');
  await page.getByRole('button', { name: 'Verify email' }).click();
  await page.getByText('The code is invalid or expired.', { exact: false }).waitFor();
  await page.getByLabel('Six-digit code').fill(code);
  await page.getByRole('button', { name: 'Verify email' }).click();
  await page.waitForURL(/\/login/);
  check('signup, invalid code and fixture email verification');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/workspace/);
  check('password login and first-time workspace');
  await page.getByRole('link', { name: 'Complete profile' }).click();
  await page.waitForURL(/\/profile$/);
  check('onboarding opens the incomplete profile');
  const userId = (await db.collection('users').findOne({ email }))._id;
  await page.getByText('My account ID').click();
  await page.getByText(userId, { exact: true }).waitFor();
  check('profile shows the signed-in account ID');
  assert.ok(await db.collection('monitor_events').findOne({category:'http',action:'get_workspace',userId}));
  check('request trace records the authenticated workspace account');
  const profile = {
    nationality: 'Exampleland', currentLocation: 'Example City', degreeTitle: 'BSc Computing',
    degreeInstitution: 'Example College', degreeCountry: 'Exampleland', graduationYear: '2025',
    classification: 'Second class', gpa: '3.5', gpaScale: '4', fields: 'Computer science',
    intake: '2027', fundingTypes: 'Scholarships', timezone: 'Africa/Lagos',
    maxAnnualTuition: '10000', tuitionCurrency: 'USD', testStatus: 'Planned',
    researchExperience: 'Synthetic project note for browser testing.',
  };
  for (const [name, value] of Object.entries(profile)) await page.locator(`[name="${name}"]`).fill(value);
  await page.getByLabel('Add target countries').fill('Canada');
  await page.getByLabel('Add research interests').fill('Distributed systems');
  await page.getByRole('button', { name: 'Save profile' }).click();
  await page.getByText('Profile saved.', { exact: false }).waitFor();
  await page.reload();
  for (const [name, value] of Object.entries(profile)) assert.equal(await page.locator(`[name="${name}"]`).inputValue(), value, `Profile ${name} did not persist`);
  assert.ok(await page.getByText('Canada', { exact: true }).count());
  assert.ok(await page.getByText('Distributed systems', { exact: true }).count());
  check('profile fields and study goals persist after reload');
  await page.goto(base + '/workspace');
  await page.getByRole('heading', { name: 'Start discovery' }).waitFor();
  await page.getByRole('link', { name: 'Start discovery' }).click();
  await page.waitForURL(/\/workspace#find-online$/);
  assert.match(page.url(), /\/workspace#find-online$/);
  await page.getByRole('link', { name: 'Browse or import a program' }).click();
  await page.waitForURL(/\/programs$/);
  check('onboarding and no-provider discovery links work');
  const program = {
    id: 'browser-synthetic-msc', type: 'msc_program', institution: 'Example University',
    name: 'MSc Synthetic Systems', country: 'Canada', intake: '2027', field: 'Computer science',
    sourceEvidence: { sourceUrl: 'https://example.edu/msc-synthetic', checkedAt: new Date().toISOString(),
      excerpt: 'Synthetic MSc program for isolated browser testing.', uncertainty: '', verification: 'reviewed' },
    eligibilityStatus: 'unclear', reviewStatus: 'pending',
  };
  await page.getByText('Add an opportunity', { exact: true }).click();
  await page.getByLabel('Opportunity record JSON').fill(JSON.stringify(program));
  await page.getByRole('button', { name: 'Validate and save for review' }).click();
  await page.getByRole('heading', { name: program.name }).waitFor();
  await page.getByRole('link', { name: 'Save or start checklist' }).click();
  await page.getByRole('heading', { name: program.name }).waitFor();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Unsave' }).waitFor();
  await page.getByRole('button', { name: 'Start checklist' }).click();
  await page.getByText(/0 of \d+ steps complete/).waitFor();
  await page.goto(base + '/workspace?view=applications');
  await page.getByRole('heading', { name: program.name }).waitFor();
  await page.getByLabel('Next step').fill('Confirm the official application page');
  await page.getByRole('button', { name: 'Save application details' }).click();
  await page.getByText('Application details saved.').waitFor();
  await page.reload();
  assert.equal(await page.getByLabel('Next step').inputValue(), 'Confirm the official application page');
  check('synthetic program import, save, checklist and application plan persist');
  await page.goto(base + '/workspace');
  stage('global workspace chat');
  await page.goto(base + '/discovery');
  await page.getByRole('heading', { name: 'Find professors', exact: true }).waitFor();
  await page.screenshot({ path: 'test-results/discovery-desktop.png' });
  const assistant = page.getByRole('dialog', { name: 'Ask GradReach' });
  await page.getByRole('button', { name: 'Ask GradReach' }).click();
  await assistant.getByRole('button', { name: 'Deadlines', exact: true }).click();
  await page.waitForFunction(() => {
    const message = document.querySelector('dialog[open] p[role="status"]')?.textContent?.trim();
    return Boolean(message && !message.includes('Checking reviewed sources'));
  });
  await assistant.getByLabel('Your question').fill('What documents do I need?');
  await assistant.getByRole('button', { name: 'Send question' }).click();
  await assistant.getByText('What documents do I need?', { exact: true }).waitFor();
  await assistant.getByText('What deadlines are coming up?', { exact: true }).waitFor();
  assert.equal(await assistant.locator('[aria-label="Answer sources"]').count(),0);
  assert.doesNotMatch(await assistant.innerText(),/Gemini|Local · Reviewed/);
  await page.screenshot({ path: 'test-results/gradreach-chat.png' });
  await page.keyboard.press('Escape');
  await assistant.waitFor({ state: 'hidden' });
  check('Ask GradReach answers locally and retains follow-ups outside the workspace feed');
  stage('search notifications');
  const runs = db.collection('workspace_discovery_job_runs');
  const ids = [1,2,3].map(n => ({ userId, key: 'notification-fixture-' + n }));
  await runs.insertMany(ids.map(_id => ({ _id, updatedAt: new Date(), run: { system: 'opportunity', state: 'failed' } })));
  await page.goto(base + '/inbox');
  const bell = page.getByRole('button', { name: 'Search activity' });
  await bell.getByText('3').waitFor();
  assert.equal(await page.getByText(/Search stopped/).first().isVisible(), false);
  await bell.click();
  const activity = page.getByRole('dialog', { name: 'Search activity' });
  assert.equal(await activity.getByText('Search stopped').count(), 3);
  await activity.getByRole('button', { name: 'Mark all as read' }).click();
  await activity.getByText(/caught up/).waitFor();
  assert.equal(await runs.countDocuments({ _id: { $in: ids }, liveReadAt: { $exists: true } }), 3);
  await runs.deleteMany({ _id: { $in: ids } });
  await page.keyboard.press('Escape');
  check('stopped runs stay behind the bell and bulk read receipts persist');
  const privatePaths = ['/profile', '/profile/plan', '/profile/usage', '/workspace', '/programs',
    '/discovery', '/leads', '/confirmed-professors', '/drafts', '/outreach'];
  for (const path of privatePaths) {
    const response = await page.goto(base + path);
    assert.ok(response?.status() < 500, `${path} failed`);
    assert.ok(!/\/login/.test(page.url()), `${path} lost the session`);
  }
  check('authenticated applicant and outreach routes render');
  const admin = await page.goto(base + '/profile/usage/admin');
  if (admin?.status() !== 403) await page.waitForURL(/\/recovery\/forbidden/);
  assert.ok(admin?.status() === 403 || page.url().endsWith('/recovery/forbidden'), 'Regular account accessed owner page');
  check('owner page denies a regular account');
  currentStep = 'administration and support';
  await page.goto(base + '/admin');
  await page.waitForURL(/\/recovery\/forbidden/);
  for (const view of ['requests','reports','alerts','users/'+owner]) {
    await page.goto(base+'/admin/'+view);
    await page.waitForURL(/\/recovery\/forbidden/);
  }
  check('student denied access to administration and direct investigation links');
  await page.goto(base + '/inbox');
  await page.getByRole('button', { name: 'Turn reminders off' }).click();
  await page.getByRole('button', { name: 'Turn reminders on' }).waitFor();
  await page.getByRole('button', { name: 'Request support' }).click();
  await page.getByRole('button', { name: 'Mark as read' }).click();
  await page.getByText('Read', { exact: true }).waitFor();
  await page.reload();
  await page.getByText('Read', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Turn reminders on' }).waitFor();
  check('support case, read state and reminder preference persist');
  const secondContext = await browser.newContext();
  const secondPage = await secondContext.newPage();
  const secondEmail = 'browser-two@example.test';
  // Signup is intentionally limited to one new account per client IP each minute.
  await delay(Math.max(0, 61_000 - (Date.now() - firstSignupAt)));
  await secondPage.goto(base + '/signup');
  await secondPage.getByLabel('Name', { exact: true }).fill('Browser Two');
  await secondPage.getByLabel('Email address').fill(secondEmail);
  await secondPage.locator('input[name="password"]').fill(password);
  await secondPage.getByRole('button', { name: 'Create account' }).click();
  await secondPage.waitForURL(/\/verify-email/);
  await secondPage.getByLabel('Six-digit code').fill(await fixtureCode(secondEmail, 'Verify'));
  await secondPage.getByRole('button', { name: 'Verify email' }).click();
  await secondPage.waitForURL(/\/login/);
  await secondPage.getByLabel('Email address').fill(secondEmail);
  await secondPage.getByLabel('Password', { exact: true }).fill(password);
  await secondPage.getByRole('button', { name: 'Sign in', exact: true }).click();
  await secondPage.waitForURL(/\/workspace/);
  await secondPage.goto(base + '/profile');
  assert.equal(await secondPage.locator('[name="degreeTitle"]').inputValue(), '');
  assert.equal(await secondPage.getByText(userId, { exact: true }).count(), 0);
  await secondPage.goto(base + '/programs');
  assert.equal(await secondPage.getByRole('heading', { name: program.name }).count(), 0);
  await secondPage.goto(base + '/inbox');
  await secondPage.getByText(/No updates yet/).waitFor();
  await secondPage.getByRole('button', { name: 'Turn reminders off' }).waitFor();
  assert.equal((await context.request.get(base + '/api/application-calendar')).status(), 200);
  const { threads } = await (await context.request.get(base + '/api/chat')).json();
  const chatUrl = base + '/api/chat?id=' + threads[0].id;
  assert.equal((await (await context.request.get(chatUrl)).json()).turns.length, 2);
  assert.equal((await secondContext.request.get(chatUrl)).status(), 404);
  const deletion = { headers: { Origin: base }, data: { id: threads[0].id } };
  assert.equal((await secondContext.request.delete(base + '/api/chat', deletion)).status(), 404);
  assert.equal((await context.request.delete(base + '/api/chat', { ...deletion, headers: { Origin: 'https://other.test' } })).status(), 403);
  assert.equal((await context.request.delete(base + '/api/chat', deletion)).status(), 200);
  assert.equal((await context.request.get(chatUrl)).status(), 404);
  check('persistent chat history, account isolation, origin checks and deletion');
  await secondContext.close();
  check('inbox and preferences isolated across accounts');
  check('separate browser account cannot see the first profile or program');
  const recoveryContext = await browser.newContext();
  const recoveryPage = await recoveryContext.newPage();
  recoveryPage.setDefaultTimeout(15000);
  recoveryPage.setDefaultNavigationTimeout(15000);
  stage('password recovery request');
  await recoveryPage.goto(base + '/forgot-password');
  await recoveryPage.getByLabel('Email address').fill(email);
  await recoveryPage.getByRole('button', { name: 'Send reset code' }).click();
  await recoveryPage.getByLabel('Six-digit code').waitFor();
  stage('password recovery code');
  await recoveryPage.getByLabel('Six-digit code').fill('000000');
  await recoveryPage.getByText('The code is invalid or expired.', { exact: false }).waitFor();
  await recoveryPage.getByLabel('Six-digit code').fill(await fixtureCode(email, 'Reset'));
  await recoveryPage.getByLabel('New password').waitFor();
  stage('password recovery update');
  const newPassword = 'ChangedSyntheticPass123';
  await recoveryPage.getByLabel('New password').fill(newPassword);
  await recoveryPage.getByLabel('Confirm password').fill(newPassword);
  await recoveryPage.getByRole('button', { name: 'Set new password' }).click();
  await recoveryPage.getByText('Password updated.', { exact: false }).waitFor();
  stage('password recovery browser close');
  await recoveryContext.close();
  stage('session revocation');
  await page.goto(base + '/workspace');
  await page.waitForURL(/\/recovery\/session-expired/);
  stage('recovered sign-in page');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/login/);
  stage('recovered sign-in request');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(newPassword);
  const reloginResponse = page.waitForResponse(response => response.url().endsWith('/api/account/login'));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  stage('recovered sign-in response');
  const recoveredLogin = await reloginResponse;
  assert.equal(recoveredLogin.status(), 200, 'Recovered account could not sign in');
  await page.waitForURL(/\/workspace/);
  check('invalid reset code, password recovery and session revocation');
  const artifacts = resolve('test-results');
  await mkdir(artifacts, { recursive: true });
  for (const [width, height] of [[320,568],[375,812],[390,844],[768,1024],[1366,768],[1920,1080]]) {
    await page.setViewportSize({ width, height });
    await page.goto(base + '/workspace');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (overflow) {
      const offenders = await page.evaluate(() => [...document.querySelectorAll('*')]
        .map(node => ({ tag: node.tagName, id: node.id, className: typeof node.className === 'string' ? node.className.slice(0, 90) : '',
          right: Math.round(node.getBoundingClientRect().right) }))
        .filter(node => node.right > window.innerWidth + 1).slice(0, 12));
      process.stderr.write(`Overflow at ${width}x${height}: ${JSON.stringify(offenders)}\n`);
    }
    assert.equal(overflow, false, `Workspace overflows at ${width}x${height}`);
    if (width === 320) {
      await page.screenshot({ path: join(artifacts, `workspace-${width}x${height}-after.png`), fullPage: true });
      for (const path of ['/profile', '/programs', '/outreach']) {
        await page.goto(base + path);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false,
          `${path} overflows at ${width}x${height}`);
      }
      check('profile, programs and outreach fit a 320px viewport');
      await page.goto(base + '/workspace');
    }
    if (width === 390) {
      await page.goto(base + '/discovery');
      await page.getByRole('heading', { name: 'Find professors', exact: true }).waitFor();
      await page.screenshot({ path: 'test-results/discovery-mobile.png' });
      await page.getByRole('button', { name: 'Ask GradReach' }).click();
      await assistant.getByLabel('Your question').waitFor();
      await page.keyboard.press('Escape');
      await page.goto(base + '/workspace');
      const openNavigation = page.getByRole('button', { name: 'Open navigation' });
      const openedAt = Date.now();
      await openNavigation.click();
      await page.getByRole('dialog', { name: 'Navigation' }).waitFor();
      process.stdout.write(`METRIC mobile drawer click-to-visible ${Date.now() - openedAt}ms\n`);
      assert.equal(await openNavigation.getAttribute('aria-expanded'), 'true');
      const dialog = page.getByRole('dialog', { name: 'Navigation' });
      const close = dialog.getByRole('button', { name: 'Close', exact: true });
      assert.equal(await close.evaluate(node => node === document.activeElement), true);
      await page.keyboard.press('Shift+Tab');
      assert.equal(await dialog.evaluate(node => node.contains(document.activeElement)), true);
      await page.keyboard.press('Tab');
      assert.equal(await close.evaluate(node => node === document.activeElement), true);
      await page.keyboard.press('Escape');
      await page.getByRole('dialog', { name: 'Navigation' }).waitFor({ state: 'hidden' });
      assert.equal(await openNavigation.getAttribute('aria-expanded'), 'false');
      assert.equal(await openNavigation.evaluate(node => node === document.activeElement), true);
      const bottom = page.getByRole('navigation', { name: 'Mobile quick navigation' });
      await bottom.getByRole('link', { name: 'Profile' }).click();
      await page.waitForURL(/\/profile/);
      await bottom.getByRole('link', { name: 'Find matches' }).click();
      await page.waitForURL(/\/workspace/);
      check('mobile drawer keyboard close and bottom navigation');
    }
    if (width === 1366) {
      const sidebar = page.getByRole('complementary', { name: 'Research sidebar' });
      const collapsedAt = Date.now();
      await page.getByRole('button', { name: 'Collapse sidebar' }).click();
      assert.equal(await sidebar.getAttribute('data-collapsed'), 'true');
      process.stdout.write(`METRIC desktop sidebar click-to-state ${Date.now() - collapsedAt}ms\n`);
      await page.getByRole('button', { name: 'Expand sidebar' }).click();
      assert.equal(await sidebar.getAttribute('data-collapsed'), 'false');
      check('desktop sidebar collapses and expands');
    }
    if (width === 390 || width === 1366) {
      await delay(1000);
      const metrics = await page.evaluate(() => ({ ...window.__gradreachMetrics,
        navigationMs: performance.getEntriesByType('navigation')[0]?.duration ?? null }));
      await page.screenshot({ path: join(artifacts, `workspace-${width}x${height}-after.png`), fullPage: true });
      process.stdout.write(`METRIC workspace ${width}x${height} ${JSON.stringify(metrics)}\n`);
    }
    check(`workspace ${width}x${height} has no horizontal overflow`);
  }
  await page.getByRole('button', { name: 'Account' }).click();
  currentStep = 'appearance and installation';
  await page.getByLabel('Appearance').selectOption('dark');
  await page.reload();
  await page.waitForFunction(() => document.documentElement.classList.contains('night'));
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByLabel('Appearance').selectOption('light');
  check('theme preference persists across reload');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(/\/login/);
  await page.goto(base + '/workspace');
  await page.waitForURL(/\/login/);
  check('sign out revokes protected access');
  currentStep = 'offline shell';
  for (const size of [192, 512]) {
    const icon = await context.request.get(base + '/api/icon?size=' + size);
    assert.equal(icon.status(), 200);
    assert.equal((await icon.body()).readUInt32BE(16), size);
  }
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  const offline = await page.goto(base + '/workspace');
  assert.equal(offline?.status(), 503);
  await page.getByText('You’re offline').waitFor();
  assert.deepEqual(await page.evaluate(() => caches.keys()), []);
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Retry workspace' }).click();
  await page.waitForURL(/\/login/);
  check('install icons, offline recovery and private cache isolation');
  assert.deepEqual(errors, [], 'Browser JavaScript errors');
  check('no uncaught browser errors');
  process.stdout.write(`Browser checks passed: ${passed}\n`);
} catch (error) {
  process.stderr.write(`Browser check failed at ${currentStep}: ${error instanceof Error ? error.message : String(error)}\n`);
  throw error;
} finally {
  await browser?.close();
  server.kill();
  await delay(1000);
  await db.dropDatabase();
  await client.close();
  await rm(mailbox, { recursive: true, force: true });
}
