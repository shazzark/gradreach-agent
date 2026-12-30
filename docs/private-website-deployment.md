# Account-based website deployment

The account-based website is in development. Source checks alone cannot verify a deployment or live mail, discovery or outreach providers. Complete an independent security and operational review before publishing it.

## Application configuration

Run `npm run build`, then `npm start` with Node.js 22 or newer. The standard Next.js server uses the deployment's `PORT` and `HOSTNAME` settings. Manual discovery progress uses persisted run records and polling.

Set the following values in the host's private environment settings:

- `MONGODB_URI` and optional `MONGODB_DATABASE` for account and workspace records.
- `AUTH_SECRET`, a random secret of at least 32 UTF-8 bytes, identical across application instances. Changing it invalidates existing sessions and outstanding verification and reset codes.
- `AUTH_URL`, the public canonical HTTPS origin, and `AUTH_TRUST_HOST=true` only when the host is trusted.
- `AUTH_TRUST_PROXY=true` only behind a trusted proxy that replaces client-supplied forwarding headers. Otherwise all clients share an unknown IP rate-limit key.
- `RESEND_API_KEY` and `AUTH_MAIL_FROM` for verification and password recovery mail. Mail requires a key and sender in all environments. A missing or blank `AUTH_MAIL_FROM` falls back to `EMAIL_FROM`. See [Resend diagnostics](deployment-fly.md#diagnose-account-mail).
- `SEARCH_PROVIDER_API_KEY` for explicitly requested Brave searches. Optional Gemini settings are documented in the README.

Do not expose these values to client-side code or commit them. Auth.js uses HttpOnly, SameSite=Lax session cookies, with Secure cookies in production. Session access checks the account's current token version.

## Worker and data boundaries

The gated discovery worker iterates verified accounts and uses each account's isolated workspace. `GRADREACH_DISCOVERY_SCHEDULER_ENABLED=true` enables the worker. Review its provider budget and scheduling before enabling it.

The legacy Gmail outreach worker uses separate prototype collections and shared local credentials. It does not deliver account-workspace outreach. Per-user Gmail authorization, automated sending, and reply synchronization are not implemented for account workspaces. Keep `OUTREACH_SENDING_ENABLED` unset until those integrations are designed, authorized, and verified.

Back up MongoDB and configure authentication, authorization, TLS, rate limiting, monitoring, and operational recovery before deployment. Source evidence and outreach approval remain review-gated. No live provider or deployment has been verified here.
