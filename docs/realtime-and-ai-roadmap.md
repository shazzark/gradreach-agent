# GradReach after PR #23

The [complete roadmap](roadmap.md) continues through Phase 34. Usage tracking and administration belong to Phase 20.

[Phase 14](phase-14-live-discovery.md) supersedes earlier website provider and startup instructions. Web search uses Gemini only. The live provider and hosted rollout remain unverified.

Phase 14 merged in PR #27. [Phase 15A](phase-15-application-pilot.md) begins with a synthetic benchmark. [Phase 16](phase-16-assistant.md) adds cited workspace answers and optional scheduled research. [Phase 17](phase-17-evaluation.md) evaluates the assistant and defers fine-tuning. Earlier milestones in the [implementation plan](implementation-plan.md) describe several versions of the product. A working adapter or passing fixture does not prove a live provider works.

## Where we stand

| Original phase | Current account-based product |
|---|---|
| 0–2 · Foundation | Implemented. Profiles, account-scoped MongoDB repositories, approval checks and five-send limit exist. |
| 3 · Professor discovery | Bounded allowlist, open-web and hybrid searches exist. Real yield against the 200-record target remains unverified. |
| 4 · Assessment | Implemented conservative comparisons. Incomplete evidence stays unclear. |
| 5 · Drafts and fit | Reviewed-source templates and optional Gemini adapters exist. The web app has evidence triage. Live model quality and wider AI assistance are unverified. |
| 6 · Gmail | Legacy local integration only. Account-specific consent, delivery and reply sync remain open. |
| 7 · Website | Superseded by verified email accounts, password recovery and private workspaces. |
| 8 · Scheduled outreach | Partial. Account planning and controls exist. The legacy worker cannot deliver account queues. Keep sending off. |
| 9 · Scheduled discovery | Gated account worker implemented separately. Web-only Fly startup launches no workers. Hosted operation is unverified. |
| 10 · Live updates | Reopen for accounts. The historical Socket.IO implementation is absent. Manual professor search refreshes every three seconds while active. The in-process event bus cannot reach another process. |
| 11 · Opportunities | Manual MSc, scholarship and graduate searches, source review, short application instructions, saved matches and resumable checklists exist. Full application guidance is incomplete. |
| 12 · Provider adapters | Gemini with Google Search and Brave implemented in Phase 13B. Reddit and Quora remain placeholders pending approved access. |

PRs #17–23 also added mail diagnostics, verification and recovery improvements, the applicant journey, error pages, compiled startup and public indexing. See the [gap audit](spec-gap-audit.md) and [Fly checks](deployment-fly.md). Confirm the deployed version separately.

## Phase 13 · Establish a reliable search baseline

Phase 13B adds Gemini-first discovery with Brave backup. Phase 15 evaluates classification separately. See the [Phase 13 fixture report and live checklist](phase-13-search-reliability.md).

Use synthetic accounts and fixture providers first. Trace a professor run and a program/funding run from profile preferences through source checks, review, saving, reload and checklist updates. Record counts, rejection reasons, elapsed time and duplicate handling. Verify one explicitly authorized live search per workflow only with provider access and available budget. Brave has separate quotas and billing from Gemini.

**Pass when** a second account cannot access either run, results survive restart, and empty results, provider failure and budget exhaustion are distinguishable. Retain a separate live-verification status.

## Phase 14 · Authenticated Socket.IO updates

1. Verify that a Socket.IO endpoint can coexist with Next production startup and Fly upgrades. Evaluate a separate persistent service if the Next CLI must remain untouched. Keep the web-only image free of scheduler and sender processes.
2. Authenticate handshakes against the server session, verified account and token version. Require an allowed origin. Server code derives account rooms and checks run ownership. Reject client-selected account IDs. Revalidate on reconnect, expiry, logout and password reset.
3. Persist progress and results before broadcasting. Implement a durable per-account event feed or outbox for separate workers and replicas. Reconcile missed writes from MongoDB. Use opaque run IDs, sequence numbers, stage, counts and status only. Fetch newly saved records through authorized reads. Never broadcast page text, queries, profiles, tokens or addresses.
4. Update professor, program and scholarship results as they arrive. Show accessible in-app completion, partial and failure notices across pages. Persist unread status and deduplicate by run and terminal transition.
5. Reconnect with bounded backoff and jitter. Resume from a cursor or reload the latest snapshot. Retain the existing three-second active-run poll and extend fallback to opportunity searches. Stop polling when synchronized or finished. Neither reconnect nor refresh starts a search.

**Pass when** two users and two tabs see only their own updates, including a separate worker completion. Test rejected origins, revoked sessions, duplicate and out-of-order events, a disconnected browser, server restart, blocked sockets and polling-only completion. Verify no extra provider requests, approval changes or sends.

## Phase 15 · Gemini free-tier pilot

Begin with one question on an official program page, “What documents do I need, and how do I apply?” Compare the existing extractor with an already-trained Gemini model on the same examples. Training a new model is unnecessary for this experiment.

- Keep the GradReach Google project on the free tier. Confirm the selected model and current quotas in AI Studio. Use server-only `LLM_PROVIDER_API_KEY` and explicitly set `LLM_PROVIDER_MODEL` to a model with free access. Never silently switch providers or use paid capacity. Disable the pilot if free access cannot be confirmed.
- Start with synthetic fixtures. Review provider data terms before a live pilot. Only send approved, minimized public excerpts. Exclude private profiles, messages, personal contact details, transcripts, credentials and applicant documents. Treat page content as untrusted data.
- Require structured claims with literal supporting quotes. Validate each quote against the stored excerpt and attach the source URL and date from storage. Flag missing or conflicting evidence as unclear. Keep GPA, eligibility and funding decisions in deterministic checks and human review.
- Enforce project and per-account request and token limits before calls, bound response size and time, and cache by source content, model and prompt version within the correct access scope. Log aggregate counts and sanitized errors only. On missing configuration, quota exhaustion, 429, timeout or invalid output, retain ordinary discovery and review.

**Pass when** fixtures cover source conflicts, injected instructions, missing facts and quota failures. Require zero unsupported accepted claims in the evaluation set and report both correct answers and abstentions. No model can approve, send or bypass unverified-host restrictions.

## Phase 16 · Source-backed assistant

Support two entry points. Applicants can ask questions directly or opt into a background research agent that checks saved goals within the existing search budget. Both must cite sources and route recommendations to the applicant. Neither can approve outreach, send messages or submit applications.

Retrieve only relevant dated evidence authorized for the current account. Start with existing MongoDB search and add vector retrieval only if measured recall requires it. Explain match reasons locally using the applicant profile and validated evidence. Display links, dates and unknowns. Recheck deadlines before use.

**Pass when** multi-account retrieval tests prevent leakage and a held-out question set shows improved supported answers over Phase 15 without losing citation accuracy. Re-run typecheck, tests, production and server builds plus disposable MongoDB and browser checks before release.

## Phase 17 · Decide whether to fine-tune

Keep a reviewed evaluation set separate from training examples. Prefer synthetic and reusable public material. Require explicit consent, rights, minimization, retention and deletion rules before collecting feedback for training. Saved matches alone do not prove eligibility. Track citation errors, missed facts, false eligibility claims, latency and cost. Compare prompts and retrieval with any proposed fine-tune on the same held-out cases.

**Decision gate** Proceed only if a recurring measurable problem survives simpler fixes, a model supports the required training workflow, and the owner separately approves costs. Keep changing admissions facts in dated sources. Per-account Gmail, automated delivery and live sends require their own authorization and are outside these phases.
