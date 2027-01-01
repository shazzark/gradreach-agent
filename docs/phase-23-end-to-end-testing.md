# Phase 23 · End-to-end testing

## Scope and evidence standard

This phase uses synthetic accounts, deterministic provider responses, mocked account mail, mocked Paystack, and disposable MongoDB 7 databases. A fixture pass establishes application behavior against that fixture only. It does not establish live Gemini access, email delivery, payment settlement, or deployment behavior. Record command results from this branch below; earlier phase reports are historical evidence, not reruns.

The test environment and cleanup procedure are in [the local guide](local-testing-guide.md). Integration tests require `MONGODB_TEST_URI` ending in `/gradreach_test`. Browser tests use a different disposable database. Production data, real emails, real payments and paid Gemini requests are excluded.

## Verification record

| Check | Result on this branch | Evidence or limitation |
| --- | --- | --- |
| `npm run typecheck` | Passed | Run on this branch before and during the final local build. |
| `npm test` | Passed | 497 tests; 487 passed, 10 opt-in MongoDB skips, 0 failed. Rerun after navigation changes. |
| `npm run test:mongodb` | Passed | 2 auth and 9 workflow/storage integration tests; 0 failed or skipped; disposable standalone MongoDB 7. |
| `npm run test:e2e` | Passed | 25 compiled-site browser checks passed with MongoDB driver 7.10.1, including local Ask GradReach, synthetic accounts, mocked mail and six workspace viewports; Profile, Programs and Outreach also fit 320 px. |
| `npm run eval:applications` | Passed | Local guidance: 5 correct, 11 correct abstentions, 0 unsupported or missed. |
| `npm run eval:assistant` | Passed | 14/14 correct; 0 unsupported facts or citation errors. |
| `npm run build` | Passed | Next.js 16.5.2 production build, including the mobile overflow fix. |
| `npm run build:server` | Passed | Compiled Node launcher started in the browser suite and returned healthy with MongoDB. |
| `npm run ops:preflight` | Passed | Synthetic HTTPS/TLS values, no ping; expected warnings for omitted owner and spending policy. |

## Feature coverage

The following list is the acceptance inventory. Each row needs an executed test result or an explicit skip in the final report.

| Area | Required behavior | Result and evidence |
| --- | --- | --- |
| Authentication | Signup; duplicate signup; six-digit verification; invalid/expired codes; resend; login/logout; forgot/reset password; automatic PIN verification; session expiry; protected routes; account isolation | Browser: signup, invalid and valid PIN, login, reset, revoked session, logout and two-account isolation passed. Mongo auth test covers expiration, resend and rate limits. Duplicate signup is covered by fixtures, not this browser run. |
| Applicant profile | Save, edit, reload academic qualifications, GPA and scale, classification, research interests, countries, tuition budget, funding, English evidence, research experience; confirm MongoDB persistence | Browser saved synthetic profile fields and study goals, then reloaded; Mongo integration covers repository boundaries. Optional field validation remains in offline tests. |
| Discovery | Professor, MSc and scholarship search; profile-driven queries; citations; unsupported claims; deduplication; application requirements and deadlines; relationships | Offline and Mongo fixtures passed. Browser followed the no-provider import path. Live Gemini search is unverified. |
| Provider failures | Timeout, unavailable model, quota, billing, interrupted jobs and recovery | Offline provider and discovery fixtures passed; no paid provider request was made. |
| Live progress | Result arrival, refresh, reconnect, network interruption, polling fallback, completion, Mongo recovery, two-account isolation | Socket.IO authentication and revocation, feed reconnect/polling fallback, and Mongo recovery fixtures passed. Hosted reconnect is unverified. |
| Workspace | Find matches, save, checklist, stage, target date, notes, next step, calendar, Ask GradReach, citations, scholarship fit and deadlines | Browser imported a synthetic program, saved it, started a checklist and persisted an application next step. Application and assistant fixtures/evaluations passed. Other controls were not all clicked in the browser. |
| Outreach | Professor verification, draft/edit/approval fingerprint, unverified-host block, `.eml` download, duplicates, manual confirmation, replies, follow-ups, five-per-day cap and concurrent reservations | Offline and Mongo fixtures passed, including atomic daily handoffs. Outreach pages rendered; no real email was sent. Per-account automated delivery remains unimplemented. |
| Usage | Per-user and owner views, Gemini token metadata, grounding counts, cost estimates, reservations, alerts, monthly reset and missing metadata | Offline and Mongo fixtures passed. Browser rendered own usage and denied a regular account the owner page. Live provider costs are unverified. |
| Paystack | Free/Plus test checkout, verification, amount/reference/status mismatch, repeat verification, expiration, calendar permission and account isolation | Mocked test-mode and Mongo fixtures passed; no payment was initiated. Live settlement is unverified. |
| Security/recovery | Authentication, authorization, SSRF, prompt injection, validation, redaction, rate limits, production auth-bypass refusal, noindex, 401/403/404/429/500/503, offline and network failures | Offline fixtures passed; browser checked anonymous redirect, owner denial, session revocation and logout. Hosted proxy and offline behavior remain unverified. |

## Bugs and remaining gaps

| Confirmed bug | Root cause | Fix and regression | Status |
| --- | --- | --- | --- |
| Browser runner exited before startup on Windows | Node `--import` received a bare Windows absolute path | Convert the path to a file URL; compiled server health passed in browser checks | Fixed. |
| Workspace overflowed at 320 px | The full header wordmark and Account control exceeded the viewport | Show the branded icon link below `sm`; 320 px browser retest passed | Fixed. |

No live provider check is authorized by this phase. A configured, explicitly authorized staging check is still required to establish Gemini model and grounding availability, Resend delivery, Paystack behavior beyond mocks, and hosted Socket.IO reliability. Local tests cannot establish these outcomes.
