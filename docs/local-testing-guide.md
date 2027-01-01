# Local testing on Windows

This guide uses synthetic accounts and a disposable MongoDB 7 container. It does not use a personal or production database, a live Gemini request, a real email, or a payment. Keep existing `.env` and private files untouched.

## Prepare the tools

From PowerShell in the repository root, confirm Node.js 22 or newer, npm, Git, and Docker Desktop:

```powershell
node --version
npm --version
git --version
docker version
npm ci
```

`npm ci` installs the locked dependency versions. Install Docker Desktop separately if `docker version` cannot reach the engine. Browser tests use Playwright's headless Chromium. To keep the binary inside this ignored workspace directory, run:

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH=(Join-Path (Get-Location) '.playwright-browsers')
npx playwright install chromium --only-shell
```

Keep `PLAYWRIGHT_BROWSERS_PATH` set for `npm run test:e2e`. The browser suite uses its own synthetic database, separate from `gradreach_test`.

## Disposable MongoDB for integration tests

The integration runner requires a URI whose database name is exactly `gradreach_test`. The example below asks Docker for an available loopback port and stops only the container it created. Do not substitute an existing MongoDB URI.

```powershell
$gradreachTestContainer = docker run --rm -d -p 127.0.0.1::27017 mongo:7
if ($LASTEXITCODE -ne 0) { throw 'Could not start disposable MongoDB' }
try {
  $gradreachTestAddress = docker port $gradreachTestContainer 27017/tcp
  if ($gradreachTestAddress -notmatch '^127\.0\.0\.1:\d+$') { throw 'Expected a localhost port' }
  $env:MONGODB_TEST_URI = "mongodb://$gradreachTestAddress/gradreach_test"
  npm run test:mongodb
  if ($LASTEXITCODE -ne 0) { throw 'MongoDB integration tests failed' }
} finally {
  Remove-Item Env:MONGODB_TEST_URI -ErrorAction SilentlyContinue
  docker stop $gradreachTestContainer
}
```

Run the remaining offline checks from the repository root:

```powershell
npm run typecheck
npm test
npm run eval:applications
npm run eval:assistant
npm run build
npm run build:server
```

The evaluations use synthetic fixtures by default. Do not add `--gemini` unless the owner has separately confirmed current model access, free quota, billing, and data terms. The normal `npm test` run skips opt-in MongoDB tests.

## Browser and compiled server checks

Use a second disposable MongoDB database for browser testing, for example `gradreach_browser_test` on the same temporary container. Never point `MONGODB_URI` at an existing database. Use a generated local `AUTH_SECRET` and the test mail adapter supplied by the browser runner; do not use real mail or payment credentials. Run `npm run test:e2e` and inspect its run report for pages, viewports, console errors, and skipped cases.

For a manual production-build smoke check, set only isolated synthetic settings in the current PowerShell process, start `node dist/interfaces/web-server.js`, and request `http://127.0.0.1:<port>/api/health`. A 200 response proves the local server reached its test MongoDB; it does not prove Atlas, Resend, Gemini, Fly.io, or Paystack work. Stop the process after the check.

`npm run ops:preflight` does not load `.env`. Its production checks require production-like HTTPS origins and a TLS MongoDB URI. Use synthetic configuration when checking validation locally. Run `--ping` only against an authorized database; the default preflight makes no network request.

## Test boundaries

- Fixture provider responses verify handling and storage, not current Gemini availability, quota, grounding quality, or provider billing.
- Mocked mail and Paystack responses verify application logic, not deliverability or a real payment.
- Local loopback timing and a successful Docker build do not establish hosted reliability or production capacity.
- Keep every test account synthetic. Do not print secrets, verification codes, payment references, or private records in shared logs.
