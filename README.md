# GradReach Agent

GradReach helps applicants research MSc opportunities, professors, and funding using source-backed information. Search results require review before they can be used for outreach. Program eligibility and funding remain unclear when evidence is missing.

## Current development state

The application is being converted from a single-owner prototype to an account-based service. The current code provides registration, email verification, password login and recovery, revocable sessions, and separate MongoDB workspace records for each account. The public site uses standard Next.js startup and the confirmed-professor page reads MongoDB records.

This conversion is in progress. It has not been verified as a production deployment. Discovery still focuses on professor leads and reviewed opportunities. Automated end-to-end discovery of MSc applications and how-to-apply evidence remains work to be completed.

The discovery worker processes verified accounts using isolated workspaces. The legacy outreach worker uses separate prototype collections and shared Gmail credentials. Per-user Gmail authorization and delivery remain unimplemented and have not been verified. The existing five-per-day limit and human approval safeguards remain applicable to the legacy workflow.

## Requirements and checks

- Node.js 22 or newer
- MongoDB
- A private, high-entropy `AUTH_SECRET`
- A mail provider configuration for production verification and recovery email

```bash
npm install
npm run typecheck
npm test
npm run build
npm run dev
```

`npm run dev` and `npm start` use Next.js. Run `npm run build` before `npm start`. Configure the deployment's `PORT` and `HOSTNAME` as needed. The `ops:*` commands compile their own server entry points before running.

For the web-only Fly.io configuration and deployment checklist, see [the Fly.io runbook](docs/deployment-fly.md). The deployment has not yet been verified against live services.

`npm run test:mongodb` is opt-in. It writes and drops named test collections and must only target an isolated disposable `gradreach_test` database through `MONGODB_TEST_URI`. Never point it at personal or production data. Authentication and reset integration tests have separate opt-ins described in their test files.

## Configuration

Copy `.env.example` to an ignored `.env` for local settings. Process environment variables take precedence. Never commit credentials or private profile data.

- `MONGODB_URI` is required for accounts and workspace data. `MONGODB_DATABASE` selects the database when set.
- `AUTH_SECRET` must contain at least 32 UTF-8 bytes and is required for account authentication and session protection. Store it securely and use the same value across instances.
- `AUTH_URL` specifies the canonical deployed origin. Set `AUTH_TRUST_HOST=true` only for a trusted host configuration.
- `AUTH_TRUST_PROXY=true` enables forwarded client IP handling. Enable it only behind a trusted proxy that replaces client-supplied forwarding headers. With it unset, rate limits use an unknown IP value.
- `RESEND_API_KEY` and `AUTH_MAIL_FROM` configure verification and recovery mail. `EMAIL_FROM` is accepted if `AUTH_MAIL_FROM` is unset. Account mail requires both a key and a sender in every environment. For automated tests, use the injected mail adapter. Verification and reset codes are never written to the console.
- `SEARCH_PROVIDER_API_KEY` enables Brave Search. `LLM_PROVIDER_API_KEY` and `LLM_PROVIDER_MODEL` configure optional Gemini features.
- `GRADREACH_DISCOVERY_SCHEDULER_ENABLED` and `OUTREACH_SENDING_ENABLED` remain explicit opt-ins for the discovery and legacy outreach workers. Keep both disabled until their target and credentials have been reviewed.

Registration and password recovery use short-lived, single-use email codes. Auth.js sessions are checked against the account's token version. A password reset or logout increments that version to invalidate existing sessions. Login rate limits and audit events are stored in MongoDB. An email address verified this way confirms mailbox access only.

## Discovery and review

Use `/discovery` to choose a country and search mode. Allowlist mode uses reviewed exact hosts, open-web mode searches beyond them, and hybrid starts with the allowlist. The bounded manual search records run details and keeps unverified-host leads for human review. Unverified-host leads remain ineligible for drafting and approval.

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
