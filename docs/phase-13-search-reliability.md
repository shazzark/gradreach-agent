# Phase 13 · Search reliability

[Phase 14](phase-14-live-discovery.md) supersedes earlier website provider and startup instructions. Web search uses Gemini only. The live provider and hosted rollout remain unverified.

The [roadmap](realtime-and-ai-roadmap.md) starts with a measurable search baseline. Live updates in Phase 14 should reflect records an applicant can recover after reconnecting. A green fixture run cannot establish current Brave yield, production availability or eligibility.

## What changed

The program search action redirects with the completed run ID. The Programs page looks up that ID in the signed-in applicant's ten most recent runs. Unknown, old and foreign IDs show generic history guidance. Each history entry includes a plain-language outcome, elapsed time when available and rejection counts. Empty results, rejected evidence, existing matches, partial results, provider failures and exhausted budgets have different guidance. No provider response text is displayed. Professor searches retain their existing progress, diagnostics and review gates.

## Reproduce the offline check

Use an isolated local MongoDB 7 container. The integration suite writes and cleans up test data. Never point it at a shared database. Run from a PowerShell session with Docker running and dependencies installed.

```powershell
$container = docker run --rm -d -p 127.0.0.1::27017 mongo:7
if ($LASTEXITCODE -ne 0) { throw 'Could not start disposable MongoDB' }
try {
  $address = docker port $container 27017/tcp
  if ($address -notmatch '^127\.0\.0\.1:\d+$') { throw 'Expected loopback port' }
  $env:MONGODB_TEST_URI = "mongodb://$address/gradreach_test"
  npm run test:mongodb
  if ($LASTEXITCODE -ne 0) { throw 'MongoDB integration failed' }
} finally {
  Remove-Item Env:MONGODB_TEST_URI -ErrorAction SilentlyContinue
  docker stop $container
}
```

Run `npm run typecheck`, `npm test`, `npm run build` and `npm run build:server` separately. The normal suite skips opt-in database checks. No Brave, Gemini or mail keys are needed for these fixtures.

## Recorded fixture run

| Workflow | Queries | Results | Pages | Saved | Rejection | Repeat duplicates | First run |
|---|---:|---:|---:|---|---|---:|---:|
| Japan professor | 1 | 2 | 1 | 1 lead with 1 professor record | 1 exact_host | 1 | 421 ms |
| Belgium programs and funding | 4 | 3 | 2 | 1 MSc and 1 scholarship | 1 unverified_result_host | 2 | 555 ms |

Times are single local measurements, including database writes. Two program sources returned no results. Both repeats saved zero new leads or opportunities. The suite prints aggregate diagnostics on each run.

- The professor fixture loads persisted preferences, checks an official profile, accepts the lead for review and verifies that sending remains unapproved.
- The program fixture reviews both records and their instructions, saves each match, starts both checklists and marks documents complete. Only the MSc receives the automated eligibility assessment. Its outcome remains unclear.
- Independent MongoDB clients reload run history, decisions and progress. A second account cannot read those records. This checks application persistence across connections. It does not simulate a database outage or a full Fly restart.

## Remaining checks before live sign-off

Live verification is pending. With explicit permission and available Brave budget, configure the server's `SEARCH_PROVIDER_API_KEY` and use a synthetic account. Save the same countries and research interest (distributed systems). Run one manual Japan allowlist search and one Belgium program and funding sweep. A sweep can use multiple queries. Stop on budget or provider errors. Record only counts, duration and sanitized reason codes. Compare official source links privately, review matches, save progress, restart the local web process and check both accounts again. Never approve outreach for this check.

Phase 14 can use these fixtures to test reconnect and polling behavior. Later phases will evaluate free-tier Gemini for background research and an interactive assistant. Keep evidence verification and human approval independent of model output. No model training, billing change, sending or deployment is part of this phase.

## Phase 13B · Gemini-first discovery

The original measurements above used fixtures. Keep the Brave-only procedure for comparison. For the Gemini pilot, use the following server settings on the web process and any separately authorized worker.

| Configured keys | Discovery behavior |
|---|---|
| Neither | Web discovery disabled. Saved records stay available. |
| Only `SEARCH_PROVIDER_API_KEY` | Existing Brave search |
| Only `GEMINI_SEARCH_API_KEY` | Gemini with Google Search |
| Both | Gemini first. Brave gets one attempt if the primary fails, returns no usable citations or returns only links outside the requested host set, provided another search slot is available. |

Use a dedicated search key. The drafting key never enables discovery. Set `GEMINI_SEARCH_MODEL` to a model ID supporting Google Search if the default `gemini-2.5-flash` is unavailable. Verify the model and grounding allowance in [Google AI Studio](https://aistudio.google.com/) and [Google's pricing table](https://ai.google.dev/gemini-api/docs/pricing) before use. For a free-only pilot use an unbilled project. Verify Brave quota independently or omit its key. The app cannot determine account billing from a key. One Gemini request may generate multiple Google searches. The existing search limits count provider requests, not tokens, internal queries or dollars. No new usage dashboard, spending cap or billing change is included.

Manual, scheduled and program searches reserve an extra slot for fallback. The five-request professor run ceiling and shared 20-search daily limit still apply. Hybrid refers to allowlisted and open-web legs, independently of provider choice. A single-request CLI run has no room for fallback. Legacy diagnostic stage names such as `brave_search` describe the search stage and cannot identify which provider handled a request.

Only country, academic terms and source filters belong in queries. Keep personal details out of free-text interests. Both providers may receive the same query. Google may use free-tier content for product improvement. Check current grounding terms, including display requirements, before public rollout. The adapter discards generated answers, extracts HTTPS citation candidates and resolves Google citation redirects without forwarding credentials. Existing page retrieval, source verification and review rules still apply. Discarded or rejected pages after retrieval do not trigger more searches.

For live verification, first test Gemini alone with synthetic interests so a successful Brave fallback cannot mask a configuration error. Check provider activity and independent official links. Repeat with both providers only when separately authorized and within quota. Record aggregate results and avoid logging prompts, keys or applicant data. Remove the Gemini search key to restore Brave-only operation.
