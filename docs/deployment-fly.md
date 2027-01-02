# Fly.io web-only deployment

This runbook prepares the account-based website for a Fly.io deployment. The deployment has not been verified against a real Fly app, Atlas cluster, mail provider, or search provider. Review security and operations before making it public. Per-user Gmail connection, automated delivery, reply synchronization, and complete program-first discovery remain unfinished.

The compiled Node server hosts Next.js and Socket.IO together. It launches no workers. Keep `OUTREACH_SENDING_ENABLED`, `GRADREACH_DISCOVERY_SCHEDULER_ENABLED`, `GRADREACH_DEV_BYPASS_AUTH`, and `MONGODB_TEST_URI` unset. Do not start those workers separately. Use the [web beta guide](web-beta.md) for DeepSeek and Brave. The Google configuration below is for Gemini deployments. See [Phase 14](phase-14-live-discovery.md) for WebSocket and polling checks.

## Create the app and configure secrets

Install the Fly CLI and log in. From the repository root, create an app using a globally unique name, without deploying it:

```sh
fly auth login
fly apps create <app-name>
```

Replace the placeholder `app` in `fly.toml` with that app name and choose the nearest supported `primary_region`. The configuration listens on port 3000 and checks `/api/health`. This web-only configuration uses MongoDB for account and workspace data and has no Fly volume. Local backup, Gmail token, and legacy preview artifacts are not durable on a Fly Machine and are not part of this deployment.

Set the values in Fly secrets, using real values locally in place of the placeholders. Do not put credentials into `fly.toml`, source control, issue comments, screenshots, or shared shell history; use your shell's secure input facilities where appropriate. Use a dedicated MongoDB database and a high-entropy `AUTH_SECRET` of at least 32 UTF-8 bytes.

```sh
fly secrets set MONGODB_URI='<atlas-connection-string>' MONGODB_DATABASE='<database-name>' AUTH_SECRET='<at-least-32-byte-random-secret>' AUTH_URL='https://<app-name>.fly.dev' NEXT_PUBLIC_SITE_URL='https://<app-name>.fly.dev' AUTH_TRUST_HOST='true' RESEND_API_KEY='<resend-api-key>' AUTH_MAIL_FROM='<verified-sender-address>' --app <app-name>
```

For an existing app, stage the public origin before redeploying. Replace the example with your actual HTTPS origin and align `AUTH_URL` with it.

```sh
fly secrets set NEXT_PUBLIC_SITE_URL='https://<app-name>.fly.dev' --stage --app <app-name>
```

`NEXT_PUBLIC_SITE_URL` is public and controls canonical URLs, social previews, crawler links and the sitemap. Use the custom domain if that is your canonical site. Omit paths, queries, fragments and credentials. The server reads the value at runtime and falls back to `AUTH_URL`.

`MONGODB_DATABASE` is optional if the connection string selects the intended database. Verification, welcome and password recovery mail require `RESEND_API_KEY` and a verified sender in every environment. A missing or blank `AUTH_MAIL_FROM` falls back to `EMAIL_FROM`. Set `GEMINI_SEARCH_API_KEY` for Gemini with Google Search. Choose an available grounding-capable model using `GEMINI_SEARCH_MODEL` (default `gemini-3.5-flash`). Check model access and pricing in AI Studio. Optionally set `LLM_PROVIDER_API_KEY` and `LLM_PROVIDER_MODEL` for Gemini features.

```sh
fly secrets set GEMINI_SEARCH_API_KEY='<dedicated-search-key>' --app <app-name>
fly secrets set GEMINI_SEARCH_MODEL='<supported-model-id>' --app <app-name>
# Optional, only when using Gemini features:
fly secrets set LLM_PROVIDER_API_KEY='<gemini-api-key>' --app <app-name>
```

Auth.js is used for sessions, but the current application has **no Google OAuth provider**; there is no Google callback URI to configure. There is no cron endpoint requiring `CRON_SECRET`. `AUTH_TRUST_HOST=true` assumes the app is accessed through the trusted Fly host; set `AUTH_URL` to the actual canonical HTTPS origin. Leave `AUTH_TRUST_PROXY` unset unless a trusted proxy is confirmed to replace client-supplied forwarding headers. When unset, rate limiting uses a shared unknown-IP key, which can affect multiple users.

## Diagnose account mail

`[account-mail] delivery_forbidden status=403 code=validation_error` means Resend rejected the email request. This line alone cannot identify which provider rule applied. A 401 indicates authentication failure. A 403 can result from test-recipient restrictions, sender-domain verification, or key scope. A successful MongoDB health check does not test Resend.

1. Run `fly status --app <app-name>` and `fly secrets list --app <app-name>`. Check the intended app, release, and that the relevant secrets are deployed to all active Machines. Staged changes have no effect until applied. Inspect names and deployment status only.
2. Confirm privately that `RESEND_API_KEY` contains the exact token with no whitespace, quotes, or Bearer prefix. GradReach reads the key at mailer creation and adds the prefix. In Resend → API Keys, confirm the key is active in the team that owns the sending domain and has send permission for that domain.
3. Check the sender in your private configuration. A nonblank `AUTH_MAIL_FROM` overrides `EMAIL_FROM`. Blank values fall through, and a malformed nonblank primary sender fails closed. Use a single mailbox or `GradReach <mailbox@your-domain.example>`, substituting the actual verified domain. In Resend → Domains, check the exact sending domain or subdomain is Verified and that the DNS records requested by Resend are present.
4. In `fly logs --app <app-name>`, look for the account-mail category near the failed request. The fixed hint `sandbox_recipient` means the provider reported test-only delivery. With the Resend test sender, use the Resend account owner's own address for tests and configure a verified sender for other recipients. The hint `sender_domain_unverified` means the provider reported an unverified domain. For `unknown`, match the timestamp to the request in Resend → Logs and review the restriction privately. Do not share raw logs, request bodies, addresses, codes, or credentials.
5. After correcting settings, request a fresh code from the verification page after its cooldown. Check delivery in Resend → Emails. A rejected request may leave a pending account, so repeated signup is unnecessary.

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

If startup logs say `tsc: not found` while running `npm run start`, check that the deployed image was built from the current `main` commit and that the machine has no stale command or entrypoint override. Docker now runs `npm run build` and `npm run build:server` in its build stage. Its runtime command and `npm start` both run `node dist/interfaces/web-server.js`. This precompiled launcher starts Next.js in production on `0.0.0.0:$PORT` without the TypeScript compiler. Inspect the machine configuration with `fly machine status <machine-id> --app <app-name>` and review any custom overrides before redeploying. Do not install development dependencies on the running machine as a workaround.

## Custom domain and hosting outages

An expired domain, failed DNS lookup or failed browser TLS handshake can prevent a request from reaching Next.js. No App Router boundary or redirect can display a page in that case. Publish an independently hosted status page on a separate registered domain and share its address in advance.

1. Compare `https://<app-name>.fly.dev/api/health` with `https://<hostname>/api/health`. If only the custom hostname fails, check the registrar for expiration, holds and nameserver delegation. Renew the domain if necessary and enable renewal alerts.
2. Check authoritative DNS records against the Fly custom-domain instructions. For direct Fly routing, compare A and AAAA records with `fly ips list --app <app-name>`. For a proxied Cloudflare record, check the configured origin target in Cloudflare.
3. Run `fly certs check <hostname> --app <app-name>` and resolve any certificate validation or renewal errors. With a CDN, also check the browser-facing certificate there. Never bypass certificate warnings.
4. If DNS and browser TLS work but the origin is down, check Fly machine health and the Fly status page. A CDN such as Cloudflare can serve a static maintenance response with HTTP 503 and `Retry-After` for origin failures. Keep API responses machine-readable and never cache signed-in content or include request details on the fallback page.

After recovery, verify both health URLs and the public home page before clearing the incident on the independent status page.

## Post-deployment smoke test

**After the Docker startup fix**, re-check the effective Resend sender. A nonblank `AUTH_MAIL_FROM` takes precedence over `EMAIL_FROM`. Confirm that the exact sender domain or subdomain is verified in the same Resend team as the API key, then check delivery to a mailbox you control. See [Diagnose account mail](#diagnose-account-mail).

1. Open `https://<app-name>.fly.dev` and request `https://<app-name>.fly.dev/api/health`; expect HTTP 200 and `{"ok":true}`.
2. Use the exact origin in `AUTH_URL` for sign-in. Redirect alternate hosts to that origin at the edge because a mismatched browser origin causes a 403 from `/api/account/login`. Register a test account, receive the verification email, verify it, sign in, and confirm an unauthenticated browser cannot access a workspace. Check recovery only with a test account and mailbox you control.
3. Confirm no development authentication bypass is configured, sending is disabled, and no discovery or outreach scheduler worker is running. Inspect the Fly configuration, secret **names** (not values), running machines and logs.
4. Check Gemini grounding access, remaining quota and outbound HTTPS access to public university sites. Use a test profile with a country and research interests. Only run an explicitly authorized bounded search. Inspect the run history, source links and check dates. Professor discovery and program discovery have separate result types. Do not claim live search works before this succeeds.
5. In a test account, save a match and start a checklist. Reload Saved and Applications to confirm persistence. Check isolation in a second account. Verify a missing link returns 404 and that an anonymous private API request returns 401. The public recovery pages offer guidance, while the API responses carry the actual status codes.

Back up MongoDB separately and establish monitoring and recovery procedures. A passing health check confirms only that the application can ping MongoDB; it does not validate email delivery, search, tenant isolation, or other application behavior.

## Verify public indexing

1. Open `/robots.txt`, `/sitemap.xml` and `/llms.txt` in a signed-out browser on the canonical live URL. Check HTTP 200, the production origin and a sitemap containing only `/`, `/privacy` and `/terms`. Inspect the landing page canonical and social preview URLs. Validate its JSON-LD with Schema.org’s validator and compare the FAQ and HowTo content with the visible text.
2. Inspect the first response with `curl.exe -sS -D - -o NUL https://<hostname>/workspace` in PowerShell. Repeat for `/discovery/runs/example`, `/sign-in`, `/verify-email`, `/forgot-password`, `/reset-password`, `/recovery/offline` and `/api/health`. Expect `X-Robots-Tag: noindex, nofollow`, including on redirects and health failures. Private HTML pages also use noindex metadata. Robots rules are crawler guidance only. Keep authentication and authorization in place.
3. In Google Search Console add a **URL-prefix** property for the exact HTTPS origin. In Bing Webmaster Tools add the same site. Select **HTML tag** for each and copy only its verification content value into private deployment settings. To use this method, configure the home page’s generated Next metadata to read those settings into `verification.google` and `verification.other['msvalidate.01']`, respectively, then redeploy. This optional wiring is not included. Check the rendered home page head for each tag, click **Verify** in both consoles and keep the tags available for re-verification. Never commit actual verification tokens. Alternatively, use the providers’ DNS verification instructions without changing app code.
4. In each console open **Sitemaps** and submit `https://<hostname>/sitemap.xml`. If Google pre-fills the origin, enter just `sitemap.xml`. Inspect the home page URL and check sitemap processing and indexing reports after crawling. Verification does not guarantee indexing or rich results.

## Local release checks

Build both outputs and start the compiled server using the commands in the README. In a second terminal with the same public origin and port settings run `node scripts/check-public-site.mjs`. It contacts loopback only. It checks redirects, indexing headers, health response shape, public access without session cookies, canonical and social tags, image dimensions and agreement between visible copy and structured data.

The Docker build accepts an optional BuildKit secret named `npm_ca` for environments that require an approved additional CA certificate to access the npm registry. It is mounted only during dependency installation. Ordinary Fly builds do not need it. Never disable certificate verification.

Local performance targets are LCP at or below 2.5 seconds and CLS at or below 0.1. A production build measured with Chromium PerformanceObserver over loopback, one navigation per viewport with no CPU or network throttling, gave these results.

| Viewport | Largest Contentful Paint | Cumulative Layout Shift |
|---|---:|---:|
| 390 × 844 | 1,432 ms | 0 |
| 1440 × 900 | 368 ms | 0 |

These are lab samples. Check the deployed origin with PageSpeed Insights and monitor field data before drawing conclusions about real users.

### When Gemini search stops working

Open Discovery and select the run, or check the recent searches on Programs. New runs retain safe failure guidance. These notices concern discovery only. Drafting and classification use their own model settings.

| Notice | What to check |
|---|---|
| Model or endpoint unavailable, or request rejected | Confirm the exact API model ID in AI Studio for the project that owns `GEMINI_SEARCH_API_KEY`. Set `GEMINI_SEARCH_MODEL` to that ID and confirm it supports Google Search grounding and generateContent. A display name like “3.5” is insufficient. |
| Key rejected or access denied | Check API restrictions, project permissions and model availability. A 403 alone does not establish a billing issue. |
| Rate or quota limit | Wait before retrying. Review project usage and rate limits in AI Studio. A 429 alone does not mean credits ran out. |
| Billing problem | Google explicitly reported billing disabled, required or not enabled. Review the linked project's billing status before changing any plan. |

These messages appear after a search. They do not monitor balances or predict expiration. Operators can list Fly secret names with `fly secrets list --app gradreach-agent`. Never paste secret values into support messages. Stored notices contain only predefined codes and exclude raw provider messages, project metadata and queries.

## Phases 18–22 release checks

Review the [current roadmap](roadmap.md), [usage policy and owner ID](phase-20-usage.md), [optional Paystack test settings](phase-21-subscriptions.md) and [production preflight and scaling runbook](phase-22-production.md). Keep test payments out of production and leave automatic mail and scheduler processes disabled on the web machine. After rebuilding the image, check the public health endpoint, verified Resend sender domain and the effective sender (`AUTH_MAIL_FROM` with `EMAIL_FROM` fallback).

For Google callback failures follow the [safe OAuth diagnostic checklist](phase-25-google-signin.md#diagnose-a-configuration-redirect). For chat configuration, web search budgets and synthetic testing see [Phase 32B](phase-32b-chat.md).

## Owner monitoring and redirect diagnostics

See [Phase 32C](phase-32c-monitoring.md) for Telegram configuration, independent uptime monitoring and administrator MFA. The compiled custom server uses loopback HTTP for Next.js internal action redirects because Fly terminates TLS at the edge. Keep the public AUTH_URL and Google callback on HTTPS. Recheck the internal origin setting when upgrading Next.js. A redirect TLS error and an OAuth rejection are separate signals.

### Check configured Gemini model IDs

After deploying, run `fly ssh console -a gradreach-agent -C "node dist/interfaces/check-gemini-models.js"`. This reads the model catalog with the running app's credentials and checks ordinary chat and discovery separately. It does not generate text, run a search or display credentials.

For HTTP 404, verify the exact bare model ID and method in the catalog. For HTTP 429, check the same project's per-minute and daily quotas in AI Studio, including **Tools → Search grounding** for web requests. A text quota does not grant search quota. A listed model still needs tool support and available quota. Use LLM_PROVIDER_MODEL for ordinary chat and GEMINI_SEARCH_MODEL for discovery and web chat. Check extraction compatibility before changing the latter.
