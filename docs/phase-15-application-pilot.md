# Phase 15A · How to apply

Use an existing Gemini model. Custom training is deferred until Phase 17 demonstrates a measurable benefit and the owner approves costs and data use.

## First experiment

Run `npm run eval:applications` offline. Eight synthetic program excerpts each have two independently labeled questions. How should the applicant apply? Which documents are required? Each answer must be a complete verbatim sentence or empty. The evaluator supplies synthetic URLs and dates locally. It checks conflicting methods, closed applications and an injection example. These narrow checks are insufficient for production.

The existing discovery extractor found **2 of 5** supported answers and missed three (two document lists and one application method). The evaluation filter rejected three risky suggestions. After filtering there were 11 correct abstentions and zero unsupported answers. Rejections overlap with abstentions or misses. A real sentence used for the wrong field counts as unsupported. No filters in this experiment change saved records.

## Optional comparison

Only after confirming the project has no paid billing, checking AI Studio model availability, free limits and data terms, set server-side `LLM_PROVIDER_API_KEY` and `LLM_PROVIDER_MODEL` in the shell. The CLI does not load .env. Run in PowerShell from the repository root.

```powershell
$env:GRADREACH_FREE_PILOT_CONFIRMED='true'
try { npm run eval:applications -- --gemini }
finally { Remove-Item Env:GRADREACH_FREE_PILOT_CONFIRMED }
```

Confirmation is an operator assertion. The CLI cannot verify billing. Only synthetic excerpts are sent. One local checkout permits one attempt per UTC day across all models, including failures. The prompt and schema together are bounded by a 4096-byte request, with 2048 output tokens, 32 KiB response and 20-second timeout. Clean responses reuse an ignored local cache keyed by model and request. Use only one checkout and operator. This cannot enforce project quotas across machines.

## Remaining work

- **15A** Compare live results against the same fixtures. Expand to held-out MSc, professor and scholarship evidence. Require zero unsupported accepted claims and better coverage before rollout. Add shared project and account reservations and scoped caching before any multi-user pilot.
- [**15B**](phase-15b-academic-profile.md) Capture academic background, grading scale, intake, language, funding needs and study preferences privately.
- [**15C**](phase-15c-eligibility.md) Compare eligibility and funding from dated sources. Distinguish met, unmet and unknown requirements.
- [**15D**](phase-15d-match-ranking.md) Explain ranked matches without predicting admission.
- [**15E**](phase-15e-evidence-recovery.md) Recheck aging evidence and recover interrupted jobs.
- **16** Build a cited assistant with optional background research.
- **17** Compare accuracy, scholarship classification, recommendation errors, citation quality, cost and latency on held-out data. Follow the [consent and training decision](realtime-and-ai-roadmap.md#phase-17--decide-whether-to-fine-tune).

## Local application guidance

Open **How to apply** on a match or in Programs. The two views share a source check. The application method and document sentence each show the source link, check date and review status. A missing quote stays unclear. Unverified sources remain for review. A checklist handoff can still link to separately imported application evidence without presenting a summary as a quotation.

New searches use the local method extractor. Both views also read previously stored excerpts without new requests, database migrations or changes to approval. The extractor recognizes a limited set of English phrases and can miss tables, incomplete sentences and multi-step instructions. Always verify the full list on the official site.

Run `npm run eval:applications` to compare the frozen PR #28 baseline with current local guidance. On the eight development examples, the local extractor found 5/5 facts and correctly abstained 11 times with zero unsupported answers. These examples informed the rules. They do not measure general accuracy. Gemini remains a separate optional comparison, with no new production calls.
