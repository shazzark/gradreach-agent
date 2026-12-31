# Phase 15A · Structured extraction

This completes the structured record work separately from the earlier [application guidance experiment](phase-15-application-pilot.md).

## Run a batch

1. Configure the existing MongoDB connection (`MONGODB_URI`) and server-side `GEMINI_SEARCH_API_KEY`. Set `GEMINI_SEARCH_MODEL` to a Gemini model available to the project that supports JSON output. Confirm quota and billing before starting. No additional variables are needed.
2. Run professor or opportunity discovery. Open Programs and expand **Extract program, professor and scholarship details**. The account's latest 20 runs of each kind supply saved IDs. The server resolves those IDs against account records, excludes rejected records, strips query strings and fragments and selects up to ten distinct new HTTPS pages. No arbitrary URL input is accepted.
3. Start extraction explicitly. Each page uses the existing bounded open-web fetch with redirect and address checks. At most 16,000 characters of cleaned public page text go to Gemini per attempt. This can include publicly listed professional contact details. No profile, private documents, messages or credentials are included in the prompt. Extraction uses model generation, with no search tool or change to search budgets. Each page can use two model calls per attempt at processing the page. Resuming an interrupted page may use additional quota.
4. Reopen Programs to check the latest job and inspect the latest 30 page records. Compare the dated source against the unreviewed JSON. The panel is a review aid. It cannot approve evidence, modify rankings, draft mail or send anything.

## Persistence and recovery

The strict Zod schemas in `src/schemas/extraction.ts` validate model drafts and stored pages. Local model IDs are converted to source-scoped hashes. Unsupported output gets one correction prompt with validation details. A second invalid response logs the source without query or fragment and skips the page. Fetch failures and empty extractions also count as skipped. HTTP or transport failures from Gemini interrupt the job so the user can fix access and resume. Source checks limit obvious unsupported claims. They cannot guarantee that a model attributed a statement to the right entity on a complex page.

A single document in `extraction_pages` holds the three arrays per account and final source URL. Atomic replacement preserves reciprocal scholarship links. Indexes cover account and source URL, university, program IDs and scholarship IDs. No cross-page identity merge is attempted. The existing programs, leads and outreach collections retain their review policy.

The `jobs` collection stores the account, URL batch, status, step, progress, skipped count, safe error category, timestamps and lease. A unique partial index limits each account to one running job. A repeated batch cannot start twice. The panel reads Mongo on reload, while running and after reconnect. Socket.IO event names and payloads are unchanged. A thrown worker error marks the batch failed. After an abrupt process exit, the next status read after five minutes without progress marks the job interrupted. Use **Resume interrupted batch**. Checkpoints advance after each page. A crash between replacement and checkpoint can repeat the last page, with the same source key preventing duplicate documents. Previously processed URLs including skipped pages stay out of new batches.

## Acceptance

| Check | Result |
| --- | --- |
| Ten discovered pages produce programs, professors and scholarships | Passed with simulated Gemini grounding, page HTML and model responses against disposable MongoDB. Live provider access remains unverified. |
| Validate every insert | Passed. Strict records and relations are parsed again before storage. |
| Retry once then skip | Passed. Tests cover malformed JSON, schema errors, unsupported claims and sanitized URL logging. |
| No unsupported eligibility rejection | Passed. Model eligibility fields are rejected. Extraction always requires verification. |
| Failure after three writes | Passed. A new repository sees three pages and resumes the remaining seven. |
| Reuse environment settings | Passed. No new runtime variables or dependencies. |

Use `npm test` for offline checks. For integration, set `MONGODB_TEST_URI` to a disposable local database named `gradreach_test` and run `npm run test:mongodb`. The suite uses fixtures and requires no Gemini credentials.
