# Phases 27–29 · Administration

## Owner access

Set the existing `GRADREACH_OWNER_ACCOUNT_ID` to the UUID shown under **Profile settings → My account ID** for the verified owner's `users._id`. Restart the web service after changing configuration. Sign in and open **Administration** at `/admin`. Check access separately using a regular account. A missing or invalid owner ID denies access. Never put an email address, OAuth subject or API key in this setting.

Every read and server action checks the authenticated account and checks verification, suspension and token version again against MongoDB. Roles and client-provided IDs cannot grant access. The owner cannot be targeted. Account controls show internal IDs and eligibility for access. Private documents, email addresses, message content and searches are excluded.

- Confirm the target ID with the user through a trusted channel before acting. Use **Revoke sessions** when an account should sign in again.
- **Suspend account** blocks new sessions and excludes the account from subsequent scheduled discovery scans. Work already in progress can finish. **Restore access** permits signing in again.
- Every access change increments the session version, so old browser sessions and socket connections fail the next validation. Simultaneous or stale submissions with the previous version fail safely.
- Changes and audit entries are written together in one MongoDB document. Account events live in `users.adminHistory`, and alert/report edits in `admin_settings.adminHistory`. The latest 12 owner actions appear on the page. Preserve those collections in backups. This is an application log, editable by database operators. For high-volume deployments plan archival before hitting the MongoDB document size limit.

## Reading the dashboard

Refresh to recalculate. Months use UTC. Registrations include unverified accounts. Active means at least one successful sign-in recorded during the month. Retention counts distinct users who signed in both last month and this month against last month's distinct sign-ins. Long-lived sessions may have no sign-in in a given period. Discovery counts runs updated this month. Host quality counts explicitly labelled professor leads. Extraction totals count program and scholarship records across saved pages, including duplicates. Payments and access passes are test data. Support links to the owner's queue.

Database connectivity reflects the current read. Mail failures count recorded delivery failures since instrumentation began. No background availability probes, mail sends, or paid provider calls run from this dashboard.

## Gemini reconciliation

1. Configure the [Phase 20 usage policy](phase-20-usage.md) and validate pricing. Open **Project usage** for token details and current reservations.
2. Set the dashboard warning percentage (1–100, default 80). This affects only the owner dashboard. It never raises the spending cap, changes the existing student warning or sends mail. An insufficient reservation takes priority over the warning.
3. Compare model requests, reported input and output tokens, grounding queries and error counts for the current and previous two UTC months. For quota errors check the project's model-specific AI Studio limits. For billing failures check the linked billing account. Absence of errors does not guarantee available quota.
4. In provider billing, filter to the same project, Gemini services and UTC month. Enter the corresponding USD amount, up to six decimals. Only enter amounts, never upload invoices or secrets. Re-enter an updated report to correct it. The difference is provider total less the sum of recorded estimates. A dash means the report or some estimates are missing. Differences can reflect discounts, tax, missing requests or other clients on the project. No payment or budget mutation occurs.

## Verification

Run `npm test` and `npm run test:mongodb` against a fresh disposable local `gradreach_test`. Tests cover UTC boundaries, thresholds, stale sessions, owner protection, action replay, suspension, restore, revocation, audit, privacy and reconciliation. Check live settings separately before relying on provider totals.
