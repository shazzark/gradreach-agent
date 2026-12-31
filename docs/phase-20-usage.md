# Phase 20 · Usage and administration

Open **Account → My usage** for the current UTC month. Manual and scheduled Gemini searches and each extraction attempt are recorded separately. A search request can cause multiple grounding queries. Offline answers, website page fetches and account-free operator tools, including Brave CLI searches, are outside this ledger.

Set `GRADREACH_OWNER_ACCOUNT_ID` to the UUID from the verified owner's MongoDB `users._id`. Only that authenticated account can open `/profile/usage/admin`. An absent or invalid ID denies access. The owner sees per-account pseudonyms and aggregate project totals. No prompts, queries, model responses, API keys or email addresses are stored in these usage records.

## Pricing and limits

By default requests are counted and dollar estimates are unknown. To enable USD estimates and monthly limits, set the same `GRADREACH_USAGE_POLICY` JSON string on the web service and discovery worker. This example is illustrative and does not represent current Google pricing.

```json
{"model":"gemini-example","inputPerMillion":1,"outputPerMillion":2,"perGroundingQuery":0.01,"reservePerCall":0.10,"accountMonthly":1,"projectMonthly":5}
```

Replace the model with the configured Gemini model and verify token and grounding rates with the provider. A malformed policy, model mismatch or insufficient funds blocks dispatch. A zero cap pauses requests. Choose a conservative reservation for the largest request. Set policy before the start of a billing month. Unpriced history is never repriced.

The `research_budgets` collection reserves both allowances in one conditional monthly update. After dispatch it settles against reported prompt, candidate and thinking tokens and the count of grounding queries. Unpriced requests, missing metadata, request failures or interrupted accounting can leave a reservation held. The displayed alert starts at 80% or when another reservation no longer fits. The provider can charge more than reserved. Caching, discounts, free allowances, tool charges and regional taxes can change the bill. Use provider billing controls as well. These application estimates cannot enforce a guaranteed bank-card spending cap.

`research_usage` tracks attempts from dispatch onward. Pending indicates no final outcome was recorded. Availability reflects the latest observed response. There are no synthetic paid health probes or automatic emails. An empty month has unknown availability. Refresh the page to update. Existing daily discovery limits still apply.
