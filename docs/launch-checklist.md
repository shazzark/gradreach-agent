# Launch checklist

This checklist separates local evidence from tasks that require a configured staging environment. It does not authorize deployment, sending email, paid Gemini requests, or live payments. Record the result and date of each check in the release record before calling the product ready for users.

## Local release gate

- [ ] Review the Phase 23 test report and Phase 24 readiness report for open failures.
- [ ] Run `npm run typecheck`, `npm test`, `npm run test:mongodb` against disposable `gradreach_test`, `npm run test:e2e` against a separate disposable database, both offline evaluations, `npm run build`, and `npm run build:server` from one commit.
- [ ] Run `npm run ops:preflight` with isolated synthetic production-like settings. Review each warning and failure. Keep test integration variables out of a real production process.
- [ ] Start `node dist/interfaces/web-server.js` with a disposable database. Check `/api/health`, signup through a mocked mail adapter, protected routes, account isolation, logout, and shutdown.
- [ ] Build the Docker image if Docker is available. Confirm startup uses the compiled server and health check.
- [ ] Inspect the final diff and confirm no personal profile, CV, transcript, token, key, OTP, email content, payment record, or test artifact is committed.

## Staging gate requiring external configuration

- [ ] Provision an isolated staging MongoDB database with TLS, indexes, backup, and restore test. Check connection limits and recovery without touching production records.
- [ ] Configure a high-entropy `AUTH_SECRET`, the intended HTTPS `AUTH_URL` and `NEXT_PUBLIC_SITE_URL`, trusted host, mail sender, owner account ID, and a reviewed usage policy. Keep workers and the development auth bypass disabled.
- [ ] Confirm the Resend sender domain and permitted recipients. Test verification and recovery only after authorization for staging email.
- [ ] Confirm the exact Gemini API model ID, Google Search grounding support, quota, billing status, and provider data terms. Record any authorized live provider check separately from fixture tests.
- [ ] Verify socket upgrades, reconnect, polling fallback, and two-account isolation behind the actual host and proxy.
- [ ] Check `/api/health`, public indexing routes, private route noindex headers, logs, startup, shutdown, and rollback in staging.
- [ ] Measure page performance and mobile interaction on the deployed origin. Local loopback metrics are a baseline only.
- [ ] Keep Paystack in test mode until pricing, tax, refunds, reconciliation, webhooks, and financial operations are approved and implemented.
- [ ] Keep automated per-account email sending off until account-specific authorization, delivery, reply sync, and operational review exist. Manual `.eml` handoff still requires explicit user action.

Follow the [Fly runbook](deployment-fly.md) and [Phase 22 production notes](phase-22-production.md) for deployment details. Do not merge or deploy solely because fixture checks pass.
