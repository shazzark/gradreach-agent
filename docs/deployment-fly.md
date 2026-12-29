# Fly.io web-only deployment

This runbook prepares the account-based website for a Fly.io deployment. The deployment has not been verified against a real Fly app, Atlas cluster, mail provider, or search provider. Review security and operations before making it public. Per-user Gmail connection, automated delivery, reply synchronization, and complete program-first discovery remain unfinished.

The image runs the standard Next.js server only; it does not launch the discovery or outreach worker. Keep `OUTREACH_SENDING_ENABLED`, `GRADREACH_DISCOVERY_SCHEDULER_ENABLED`, `GRADREACH_DEV_BYPASS_AUTH`, and `MONGODB_TEST_URI` unset. Do not start those workers separately. Manual web search is a user-initiated feature and can use Brave when configured.

## Create the app and configure secrets

Install the Fly CLI and log in. From the repository root, create an app using a globally unique name, without deploying it:

```sh
fly auth login
fly apps create <app-name>
```

Replace the placeholder `app` in `fly.toml` with that app name and choose the nearest supported `primary_region`. The configuration listens on port 3000 and checks `/api/health`. This web-only configuration uses MongoDB for account and workspace data and has no Fly volume. Local backup, Gmail token, and legacy preview artifacts are not durable on a Fly Machine and are not part of this deployment.

Set the values in Fly secrets, using real values locally in place of the placeholders. Do not put credentials into `fly.toml`, source control, issue comments, screenshots, or shared shell history; use your shell's secure input facilities where appropriate. Use a dedicated MongoDB database and a high-entropy `AUTH_SECRET` of at least 32 UTF-8 bytes.

```sh
fly secrets set MONGODB_URI='<atlas-connection-string>' MONGODB_DATABASE='<database-name>' AUTH_SECRET='<at-least-32-byte-random-secret>' AUTH_URL='https://<app-name>.fly.dev' AUTH_TRUST_HOST='true' RESEND_API_KEY='<resend-api-key>' AUTH_MAIL_FROM='<verified-sender-address>' --app <app-name>
```

`MONGODB_DATABASE` is optional if the connection string selects the intended database. Production verification and password recovery require both `RESEND_API_KEY` and `AUTH_MAIL_FROM`; configure a sender verified with Resend. `EMAIL_FROM` is accepted when `AUTH_MAIL_FROM` is unset. Set `SEARCH_PROVIDER_API_KEY` for manual Brave discovery and optionally `LLM_PROVIDER_API_KEY` and `LLM_PROVIDER_MODEL` for Gemini features:

The application reads `RESEND_API_KEY` when creating the mailer and does not strip or rewrite it. A key containing whitespace is rejected; update the Fly secret with the exact value rather than logging or printing it. `AUTH_MAIL_FROM` takes precedence when nonblank; otherwise `EMAIL_FROM` is used. Sender values are trimmed and malformed senders are rejected. Account-mail logs include a sanitized category and HTTP status; a 401 indicates an authentication failure, while 403 can indicate sender, domain, permission, or sandbox restrictions. Only allowlisted provider error names are logged. Inspect Fly logs and Resend's domain and account settings without exposing keys, addresses, or codes.

```sh
fly secrets set SEARCH_PROVIDER_API_KEY='<brave-api-key>' --app <app-name>
# Optional, only when using Gemini features:
fly secrets set LLM_PROVIDER_API_KEY='<gemini-api-key>' --app <app-name>
```

Auth.js is used for sessions, but the current application has **no Google OAuth provider**; there is no Google callback URI to configure. There is no cron endpoint requiring `CRON_SECRET`. `AUTH_TRUST_HOST=true` assumes the app is accessed through the trusted Fly host; set `AUTH_URL` to the actual canonical HTTPS origin. Leave `AUTH_TRUST_PROXY` unset unless a trusted proxy is confirmed to replace client-supplied forwarding headers. When unset, rate limiting uses a shared unknown-IP key, which can affect multiple users.

## MongoDB Atlas networking and TLS

Create a least-privilege Atlas database user and preserve database authentication. Fly Machines use dynamic/shared egress addresses; allow the appropriate Fly egress in Atlas Network Access. If stable outbound addresses are not configured, Atlas commonly needs `0.0.0.0/0`; this permits connections from any IPv4 address, so use strong credentials, least privilege, monitoring, and an appropriate network design. A dedicated static egress or private network can narrow that exposure.

Use the Atlas-provided `mongodb+srv://` connection string with TLS enabled, and verify the selected database and user privileges. The image installs `ca-certificates` so Node can validate Atlas's certificate chain. Do not disable TLS or certificate validation. If a TLS alert occurs, inspect Fly logs and the CA chain from the machine; correct the image's CA bundle or, only when an additional trusted CA is necessary, provide its PEM file securely and configure `NODE_EXTRA_CA_CERTS` to its in-container path. Retest connectivity from the Fly machine after correcting the trust configuration. Do not print the connection string or credentials in logs.

## Deploy and inspect

Once configuration and Atlas access are ready, deploy from the repository root:

```sh
fly deploy --app <app-name>
fly status --app <app-name>
fly logs --app <app-name>
fly ips list --app <app-name>
fly ssh console --app <app-name>
```

From the Fly machine, an HTTP connectivity check exercises the app's MongoDB ping without exposing the database URI:

```sh
node -e "fetch('http://127.0.0.1:3000/api/health').then(async r => { console.log(r.status, await r.text()); process.exitCode = r.ok ? 0 : 1 }).catch(() => { console.error('health check failed'); process.exitCode = 1 })"
```

Exit the SSH session when finished. Check Atlas networking, TLS, credentials and the selected database if the health endpoint returns 503. Health responses contain only a boolean and do not diagnose the underlying MongoDB failure.

If startup logs say `tsc: not found` while running `npm run start`, check that the deployed image was built from the current `main` commit and that the machine has no stale command or entrypoint override. Older revisions compiled a custom server at startup; the current image starts Next.js directly without compiling on the machine, using the `PORT` environment variable. Inspect the machine configuration with `fly machine status <machine-id> --app <app-name>` and review any custom overrides before redeploying. Do not install development dependencies on the running machine as a workaround.

## Post-deployment smoke test

1. Open `https://<app-name>.fly.dev` and request `https://<app-name>.fly.dev/api/health`; expect HTTP 200 and `{"ok":true}`.
2. Register a test account, receive the verification email, verify it, sign in, and confirm an unauthenticated browser cannot access a workspace. Check recovery only with a test account and mailbox you control.
3. Confirm no development authentication bypass is configured, sending is disabled, and no discovery or outreach scheduler worker is running. Inspect the Fly configuration, secret **names** (not values), running machines and logs.
4. If Brave was configured, run only an explicitly authorized, bounded manual search and check its recorded source evidence. Do not claim live search works before this succeeds.

Back up MongoDB separately and establish monitoring and recovery procedures. A passing health check confirms only that the application can ping MongoDB; it does not validate email delivery, search, tenant isolation, or other application behavior.
