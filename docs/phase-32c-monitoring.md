# Phase 32C · Owner monitoring

Start with **Administration**. The server checks the authenticated account against GRADREACH_OWNER_ACCOUNT_ID and the active verified user record on each view and action. [Two-step verification](phase-32c-admin-mfa.md) is available for owner access. Do not assign database roles to bypass these checks.

## Investigate an issue

1. Select an overview card or expand **Reports, logs and security** for additional cards. Open **Filters** on a detail page to narrow the results. Zero-count cards lead to empty states. The overview uses UTC months. Custom dates use the configured reporting zone.
2. In Request log, select a date shortcut or enter a range up to 366 days. Filter by account UUID, category, status, action, request UUID, reason, HTTP status, model, minimum milliseconds, tokens or micro USD. For example, filter category by `gemini` and status by `failed`. For actual HTTP counts use `http` to avoid counting operations within requests twice.
3. Inspect a row for confirmed outcomes, durations and troubleshooting suggestions. The request timeline matches the generated request ID. Previous activity lists up to 15 earlier recorded events for the same account in the preceding 30 minutes. Timing alone cannot establish a cause. Anonymous failures may lack an account.
4. Open an account for filtered views of authentication, search, applications, security, support, usage, payments and delivery. Some older records lack identifiers or timings. AI usage retains its hashed account key. A recent correlated event can link to the corresponding account. Never record private documents, questions, passwords, codes or raw errors in investigation notes.
5. Review incidents, acknowledge, add a note or resolve. A resolved incident starts a new detection window. Review [request diagnostics](phase-32c-events.md) and [report definitions](phase-32c-reports.md) before interpreting totals.

## Notification setup

Use a private bot created through the verified BotFather account. Revoke previously exposed credentials. Start a private conversation with the bot. Store its new token and your own positive numeric chat ID as private environment variables. Never place them in a Docker build argument, public variable, URL shared for support or tracked file.

```dotenv
TELEGRAM_BOT_TOKEN=
TELEGRAM_OWNER_CHAT_ID=
GRADREACH_ALERTS_ENABLED=false
GRADREACH_ALERT_THRESHOLD=3
GRADREACH_ALERT_WINDOW_MINUTES=10
GRADREACH_REPORT_TIMEZONE=Africa/Lagos
GRADREACH_DAILY_REPORT_TIME=21:00
```

Use Africa/Lagos for Abuja. Africa/Abuja is accepted as a local alias. Use 24-hour HH:mm time. Set AUTH_URL to your trusted HTTPS origin for incident links. Enable with the literal true only after confirming the bot and recipient. On Fly, set secrets in the app's Secrets panel. Do not paste values into shell history. Configuring Fly secrets may restart the application.

- Match failures by category, action and reason. Three distinct identified accounts within ten minutes trigger a warning by default. The owner can override both numbers, mute new warnings for an hour or disable daily messages under Telegram alerts. Ten matching security events or twenty other matching failures also flag repetition even without an identified account. These are investigation signals, never automatic bans.
- A 503 or recorded database failure is critical. An issue escalates once at three times the affected-account threshold or 30 matching security failures in the window. Database outages can also block recording. An unfinished discovery run with no update for 30 minutes generates a stalled-worker warning. The dashboard shows a point-in-time database ping, process uptime and memory. This does not measure host capacity.
- A single active incident is keyed by failure group. Telegram summaries include counts, a safe reason and a link to owner-only details. No user identifiers or investigation notes are sent. Resolution queues a recovery message. The worker checks once per minute, attempts up to five pending messages per tick and retries a failed delivery after five minutes up to four attempts. Delivery is best effort. A crash after acceptance can duplicate a send. Pending messages expire after a day.
- The compiled web server checks the existing spending policy and dashboard threshold. No pricing policy means unpriced calls and no spending alert. The daily snapshot runs on the first awake tick at or after the selected local time. An asleep app can miss reports. Multiple instances claim work through MongoDB. There is no automatic outreach, billing or notification to students.
- The worker installs expiry indexes for delivery rows (one day), owner view history and resolved incidents (90 days). Request events expire after 30 days and report snapshots after a year. Open incidents remain until resolved. TTL deletion is asynchronous. Existing operational records follow their own policies.

## Independent outage probe

Run on a separate always-on host with Node 22.6+ and a checked-out copy. Supply only AUTH_URL (HTTPS origin without trailing slash), the two Telegram settings and GRADREACH_ALERTS_ENABLED=true in the process environment. No database credentials are needed. Run `npm run ops:uptime` under a process supervisor. It probes /api/health every minute with a ten-second timeout, reports after two consecutive failures, and sends recovery once healthy. Alert state resets on process restart. The probe cannot distinguish a database failure from every other cause of 503. Check provider and Fly logs for the cause.

## Validation

Run npm run typecheck, npm test, npm run build and npm run build:server. Run test:mongodb and test:e2e only with the disposable databases in the local testing guide. The automated suite uses mocked delivery and synthetic Google identity. After deployment separately verify account linking, the owner challenge and backup codes, one aggregate test report to the intended chat and an independent test health endpoint. Never interrupt production to test outage alerts.
