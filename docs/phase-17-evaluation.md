# Phase 17 · Should GradReach fine-tune a model?

**Decision — defer training.** The observed MSc scholarship miss came from a local filter. Changing that filter resolved it without a new model. These examples give no evidence that training would improve live results.

## Reproduce the local comparison

Run `npm run eval:assistant`. The command uses a fixed clock and synthetic records in memory. It needs no credentials, database or network. The 14 cases in `evaluation/cases.ts` exercise reviewed and pending records, conflicting and incomparable grades, a prompt injection, scholarship selection, citizenship versus residence, unsupported funding, upcoming and stale deadlines. Scoring labels live in `evaluation/score.ts`.

| Measure | Original local assistant | Revised local assistant |
| --- | ---: | ---: |
| Fully correct cases | 13/14 | 14/14 |
| Correct scholarship selections or abstentions | 5/6 | 6/6 |
| Correct abstentions overall | 6/6 | 6/6 |
| Missed expected facts | 2/12 | 0/12 |
| Exact dated citations among returned records | 7/7 | 8/8 |
| Wrong record recommendations | 0 | 0 |
| Unsupported scored facts or blanket eligibility claims detected | 0 | 0 |
| Provider calls and API cost | 0 / $0 | 0 / $0 |

A missing answer loses its expected facts. A returned record with a missing, extra, wrong or incorrectly dated source fails citation scoring. A wrong record or an answer where abstention is required counts as a wrong recommendation. Scholarship selection measures which existing records were returned. It does not test the web crawler or classification of raw pages. The local adapter checks selected status lines, deadline values and a limited set of eligibility phrases. It cannot audit arbitrary prose. Latency is total wall time for the batch and varies by machine.

The deadline case explicitly requests upcoming deadlines because a general deadline question can legitimately include a labelled past date. Both runs use that same question. These 14 cases became regression examples once they informed the fix. Keep them out of training. Before making a quality claim, have an independent reviewer label a larger unseen set, freeze the version and compare on that same set without tuning against it.

## Compare candidates

Use `npm run --silent eval:assistant -- --inputs` to print the instructions and synthetic inputs without the answer key. Keep candidate predictions under ignored `private-data/`. Run `npm run eval:assistant -- --compare private-data/a.json private-data/b.json`. Results follow argument order. Each file must have the following shape, with exactly one prediction per case. This abbreviated example shows one entry.

```json
{
  "version": "journey-v1",
  "latencyMs": 123,
  "costUsd": null,
  "calls": 1,
  "predictions": [{ "caseId": 1, "answers": [] }]
}
```

Follow the exported instructions for answer fields. Use an empty answer array for abstention and null for unknown cost. Independently audit model claims before encoding them. Reported usage and eligibility flags in imported files are supplied by the evaluator. Compare correct-case deltas, misses, false positives, dated citations, latency and cost together.

## Optional Gemini run

Only after checking model availability, quota, billing and data terms in AI Studio, set `GEMINI_SEARCH_API_KEY` and `GEMINI_SEARCH_MODEL` in the operator shell. The CLI does not load .env. Confirm free access before using this PowerShell command.

```powershell
$env:GRADREACH_FREE_PILOT_CONFIRMED='true'
try { npm run eval:assistant -- --gemini }
finally { Remove-Item Env:GRADREACH_FREE_PILOT_CONFIRMED }
```

This makes one bounded generation request with synthetic inputs only. It uses the application pilot's local UTC-day lock, including on failure. The lock applies per working directory. It cannot enforce provider billing. The response must contain all cases. A malformed batch, missing configuration, existing lock or provider failure exits nonzero. The report shows total tokens when available and leaves cost unknown. Check provider billing for actual cost. No live Gemini score is claimed here.

## Feedback and training gate

No account feedback, saved matches, profiles or chat history are collected for this evaluation. Before enabling any future collection, require separate informed opt-in, documented reuse rights, removal of identifiers, restricted access, a retention deadline and working withdrawal and deletion procedures covering derived datasets. Do not use saved matches as eligibility labels. Reconsider training only if repeated failures persist across independent evaluations after retrieval and prompt changes, an appropriate model supports tuning, and the owner approves the costs and data use.
