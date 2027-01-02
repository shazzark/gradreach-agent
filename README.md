# GradReach Agent

See the [roadmap through Phase 34](docs/roadmap.md) and the [Google sign-in setup guide](docs/phase-25-google-signin.md).

GradReach helps applicants research MSc opportunities, professors, and funding using source-backed information. Search results require review before they can be used for outreach. Program eligibility and funding remain unclear when evidence is missing.

## Current development state

See the [current phase inventory and Socket.IO and Gemini roadmap](docs/realtime-and-ai-roadmap.md) before starting new work.
See [Phase 14 search, live updates and verification](docs/phase-14-live-discovery.md).

The application is being converted from a single-owner prototype to an account-based service. The current code provides registration, email verification, password login and recovery, revocable sessions, and separate MongoDB workspace records for each account. The public site uses standard Next.js startup and the confirmed-professor page reads MongoDB records.

This conversion is in progress. It has not been verified as a production deployment. Manual discovery supports professor leads, MSc programs, scholarships and graduate schemes. It preserves explicit application instructions from short official excerpts when available. Check the source for full application requirements. See the [post-PR #21 workflow audit](docs/spec-gap-audit.md) for remaining gaps and outdated guidance.

The discovery worker processes verified accounts using isolated workspaces. The legacy outreach worker uses separate prototype collections and shared Gmail credentials. Per-user Gmail authorization and delivery remain unimplemented and have not been verified. The existing five-per-day limit and human approval safeguards remain applicable to the legacy workflow.

## Requirements and checks

- Node.js 22 or newer
- MongoDB
- A private, high-entropy `AUTH_SECRET`
- A mail provider configuration for verification and recovery email in every environment

```bash
npm install
npm run typecheck
npm test
npm run build
npm run build:server
npm run dev
```

Use `npm run dev` for development. For production, run `npm run build` and `npm run build:server` before `npm start`. The compiled launcher runs Next.js on `0.0.0.0` using `PORT` (default 3000). Docker builds both outputs before startup. For local testing of an existing Next build, `npm run start:local` recompiles the launcher first. The `ops:*` commands compile their own server entry points before running.

For the web-only Fly.io configuration and deployment checklist, see [the Fly.io runbook](docs/deployment-fly.md). The deployment has not yet been verified against live services.

For isolated local checks, see the [Windows testing guide](docs/local-testing-guide.md), the [Phase 23 test report](docs/phase-23-end-to-end-testing.md), the [Phase 24 readiness report](docs/phase-24-launch-readiness.md), and the [launch checklist](docs/launch-checklist.md). Fixture tests do not verify live Gemini, mail delivery, payments, or Fly.io operation.

`npm run test:mongodb` is opt-in. It writes and drops named test collections and must only target an isolated disposable `gradreach_test` database through `MONGODB_TEST_URI`. Never point it at personal or production data. Authentication and reset integration tests have separate opt-ins described in their test files.

## Configuration

Copy `.env.example` to an ignored `.env` for local settings. Process environment variables take precedence. Never commit credentials or private profile data.

- `MONGODB_URI` is required for accounts and workspace data. `MONGODB_DATABASE` selects the database when set.
- `AUTH_SECRET` must contain at least 32 UTF-8 bytes and is required for account authentication and session protection. Store it securely and use the same value across instances.
- `AUTH_URL` specifies the canonical deployed origin. Set `AUTH_TRUST_HOST=true` only for a trusted host configuration.
- `AUTH_TRUST_PROXY=true` enables forwarded client IP handling. Enable it only behind a trusted proxy that replaces client-supplied forwarding headers. With it unset, rate limits use an unknown IP value.
- `RESEND_API_KEY` and `AUTH_MAIL_FROM` configure verification and recovery mail. `EMAIL_FROM` is accepted if `AUTH_MAIL_FROM` is unset or blank. Account mail requires both a key and a sender in every environment. For automated tests, use the injected mail adapter. Verification and reset codes are never written to the console.
- For [DeepSeek and Brave setup](docs/web-beta.md) follow the beta guide. For Gemini, set `GEMINI_SEARCH_API_KEY` and `GEMINI_SEARCH_MODEL` for web searches. These Google settings apply only in Gemini mode. `LLM_PROVIDER_API_KEY` and `LLM_PROVIDER_MODEL` configure optional Gemini features.
- `GRADREACH_DISCOVERY_SCHEDULER_ENABLED` and `OUTREACH_SENDING_ENABLED` remain explicit opt-ins for the discovery and legacy outreach workers. Keep both disabled until their target and credentials have been reviewed.

Registration and password recovery use short-lived, single-use email codes. Auth.js sessions are checked against the account's token version. A password reset or logout increments that version to invalidate existing sessions. Login rate limits and audit events are stored in MongoDB. An email address verified this way confirms mailbox access only.

## Public indexing

Set `NEXT_PUBLIC_SITE_URL` in Fly secrets to the canonical HTTPS origin, without a path or query. It falls back to `AUTH_URL`. After deployment, check `/robots.txt`, `/llms.txt`, `/sitemap.xml` and the landing page structured data. Only `/`, `/privacy` and `/terms` belong in the sitemap. Private, authentication, recovery and API routes are intentionally noindexed.

In Google Search Console and Bing Webmaster Tools, add the canonical site, verify ownership with each provider’s meta tag or DNS instructions, then submit the full HTTPS sitemap URL under **Sitemaps**. Follow the [verification guide](docs/deployment-fly.md#verify-public-indexing) and keep verification tokens out of Git.

## From a profile to an application

1. Verify your email, sign in and save countries and research interests on `/profile`. Signing in from a private page returns you to that page. The profile email field does not change your login.
2. At `/workspace`, filter existing records locally or use **Search the web** to search official sources for a saved country. An online search sends search terms to the selected search provider. Professor and program searches share the same account budget. Without a search key, [import a reviewed record](docs/program-record-format.md).
3. Review the source and date at `/programs`. The page compares approved MSc records with your current profile. Reassess to store a fresh snapshot. Choose **Save or start checklist** to return to the match.
4. Saved and Applications belong to your account. Starting a checklist saves the match. Unsaving does not cancel work in progress. Pausing moves the checklist back to Saved and preserves checked steps. Check deadlines, eligibility, documents and the application route before applying on the official site.

## Discovery and review

Use `/discovery` to find professors using a profile country and research interests. The bounded manual search records run details and keeps unverified-host leads for human review. Unverified-host leads remain ineligible for drafting and approval.

`/programs` includes separately labelled scholarship, company, and other reviewed opportunity sources. Source URLs and dates are retained. Research-interest fit does not establish admissions eligibility, funding, or affordability.

## Reset local data

Stop the website and every discovery or outreach worker before resetting data. Confirm the target database and keep a separate verified backup. The command backs up collections and selected local preview artifacts before deletion. It is not an atomic database snapshot, and concurrent writers can cause data loss or an inconsistent backup.

From the repository root in PowerShell, inspect the plan first:

```powershell
$env:GRADREACH_ALLOW_DATA_RESET='true'
npm run ops:db-reset -- --dry-run
```

To execute after reviewing the plan:

```powershell
$env:GRADREACH_ALLOW_DATA_RESET='true'; npm run ops:db-reset -- --yes
Remove-Item Env:GRADREACH_ALLOW_DATA_RESET
```

The command refuses production and database names containing `prod`. It drops **all non-system collections in the selected database**, including account and workspace records and collections from other applications sharing that database. Discovery artifacts under `private-data/discovery-previews`, `outputs/discovery-previews`, and `reports/discovery-previews` are included. Backups are saved under the ignored `private-data/backups` directory. Environment files, private profiles, Gmail token files, and the backups are preserved.

Legacy migration and local CLI procedures are recorded in the historical phase documents under `docs/`. Validate the target and deployment assumptions before running those commands.

## Extraction assumptions

After a search, open **Programs → Extract program, professor and scholarship details**. This optional step re-fetches up to ten new public pages and sends their text to the configured AI provider. Model calls can consume quota or incur charges. Check the original page before relying on any result.

- Names, degree labels, classifications, intake, documents, instructions, publications and eligibility criteria use source wording. Missing required identity fields mean the entity should be omitted. An empty list means no supported entries were found.
- Deadlines use printed ISO dates. Monetary values need an explicit three-letter currency next to the amount. Annual tuition needs a stated period. GPA retains the printed scale without conversion. Missing or ambiguous facts should remain null. Unsupported responses may instead be rejected entirely.
- Funding availability and student acceptance require explicit wording. A scholarship's existence alone does not imply full funding. Eligibility always starts at `needs_verification`. No applicant data is supplied to the model.
- IDs are stable within a source. Links require both names on the same page in a short sentence. Links across different URLs are not inferred. `fetchedAt` records the crawl and `lastVerifiedAt` records successful extraction, with no implication of human approval.
- These are unreviewed records. Existing eligibility, approval and sending checks remain separate.

See [Phase 15A extraction and recovery](docs/phase-15a-structured-extraction.md) for configuration, recovery and acceptance checks.

## Evaluate Ask GradReach

Run `npm run eval:assistant` for the offline synthetic regression suite. See [Phase 17](docs/phase-17-evaluation.md) for the scoring rules, optional Gemini comparison and decision to defer fine-tuning.

## Owner monitoring

Open Administration for account activity, request investigation, incidents and reports. Follow [Phase 32C setup](docs/phase-32c-monitoring.md) for private Telegram alerts, the independent health probe and two-step administrator verification. Alerts are off by default.
