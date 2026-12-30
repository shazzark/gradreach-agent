# Phase 15E · Evidence freshness and interrupted searches

## What applicants see

The workspace and Programs pause current comparisons if the primary source or a supporting fact was checked at least 30 days ago, is undated or is dated in the future. Historical dates and excerpts remain available for inspection. The warning does not establish that a page changed. Confirm deadlines directly with the institution.

## When pages are checked

Starting a Gemini opportunity search can recheck one older page in the selected countries after the first daily search reservation succeeds. This uses one of the existing 15 page-fetch slots and adds no Gemini request. No background process runs while the app is idle.

The oldest eligible record is considered first. Only approved, discovery-shaped records on the exact reviewed hosts for that country and source type qualify. The primary evidence must be reviewed and at least 30 days old. Records containing separate admissions, English, tuition, funding routes, intake or unrelated supporting evidence are excluded to protect manually supplied facts. Imported or unsupported sources require manual verification. Professor outreach records are outside this refresh path.

The normal bounded HTTPS fetch and open-web safety checks apply. Redirects fail closed. Comparison covers the saved excerpt (up to 1,200 characters), title and institution. Unchanged evidence retains its review and advances the check dates. A valid changed page returns to pending review with eligibility unknown. Identifiers and checklist progress remain stable. Invalid pages and network errors retain the previous evidence. A failed attempt has a 24-hour cooldown so other records can be checked. Concurrent changes block replacement. Search history reports the recheck outcome.

## Interrupted runs

When the authenticated live feed reads manual professor or opportunity runs, a run with no persisted progress for two hours is marked failed with `worker_interrupted`. The threshold matches the existing manual search lease. A conditional update protects newly written progress and completed runs. Counts and saved identifiers remain intact. An applicant can start a fresh search under the usual daily limits. Automatic replay could repeat paid queries, so recovery does not resubmit work. Scheduled discovery retains its existing recovery logic.

## Verification

Use `npm test` for freshness boundaries and `npm run test:mongodb` with a disposable `MONGODB_TEST_URI` for unchanged, failed, cooled-down and changed pages, checklist retention, account separation, and late completion. Provider and page responses are synthetic.
