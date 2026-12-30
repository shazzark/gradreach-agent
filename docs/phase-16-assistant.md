# Phase 16 · Ask GradReach

## Ask about a match

Open **Find matches → Ask GradReach**. Try “How does my GPA compare?” or “When do applications close?” Select a result for a follow-up about that opportunity. Clear the selection to search across your account again.

The authenticated action reads your saved profile and reviewed opportunities in your account. It uses local English topic rules and returns up to three results with dated HTTPS sources. Questions stay in the current interaction and are never sent to Gemini. There is no saved chat history or training collection.

Coverage includes grades, English tests, tuition, funding, eligibility, documents, deadlines and how to apply. Missing facts and evidence older than the 30-day freshness window can limit answers. A deadline is checked against today's date using stored evidence. Open the cited page to confirm the current deadline before applying. Use web discovery for new sources and review them before relying on an answer.

## Schedule research

Choose **Schedule research**, set target countries in your profile, enable the recurring discovery schedule and select **Also look for programs and funding**. The extra search is off by default. Review results in Programs. You remain responsible for verifying eligibility and submitting applications.

The existing separate worker runs via `npm run ops:discovery-scheduler` with `GRADREACH_DISCOVERY_SCHEDULER_ENABLED=true`, `MONGODB_URI`, `GEMINI_SEARCH_API_KEY` and `GEMINI_SEARCH_MODEL` configured. Use a model with Google Search grounding access. See [Fly deployment](deployment-fly.md) for service configuration. Starting the website alone does not start this worker.

After a successful recurring professor search, the worker checks the latest schedule and profile before researching the same country. Paused schedules, one-time sweeps and removed countries do not trigger companion searches. A stable request ID ties retries to the original run. Searches share the existing daily budget. Neither feature approves outreach, emails anyone or submits an application.

## Verification and limits

Four synthetic questions on one reviewed MSc produced four supported answers with the expected dated citations. The literal feed text filter matched zero full questions. This small retrieval check compares two interfaces and cannot establish general model accuracy. Expand the evaluation set before considering training.

Disposable MongoDB tests exercise account isolation. Mobile Chromium checks covered a GPA answer, a scoped tuition follow-up, clearing scope, document evidence and a second account. Scheduler tests use fixture providers. Live provider quota and availability require separate operator checks.
