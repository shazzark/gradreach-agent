# GradReach roadmap

This is the numbered roadmap for the account-based product. Implementation and live rollout are separate milestones. Older planning files describe their original milestones.

| Phase | Scope | Implementation and remaining verification |
| --- | --- | --- |
| 0–12 | Foundation and original workflows | Implemented in part. See the [original plan](implementation-plan.md) and [gap audit](spec-gap-audit.md). Legacy local tools are separate from web accounts. |
| 13 | [Search reliability and Gemini integration](phase-13-search-reliability.md) | Implemented. Verify grounding and quota with the deployed project. |
| 14 | [Real-time discovery and UX](phase-14-live-discovery.md) | Merged in #27. Verify hosted reconnects and polling. |
| 15 | [Intelligent extraction](phase-15a-structured-extraction.md), [profile](phase-15b-academic-profile.md), [eligibility](phase-15c-eligibility.md), [matching](phase-15d-match-ranking.md) and [recovery](phase-15e-evidence-recovery.md) | Merged through #35. Live Gemini extraction quality remains unverified. |
| 16 | [Conversational assistant and retrieval](phase-16-assistant.md) | Merged in #34. Local answers use reviewed evidence. |
| 17 | [AI evaluation and training decision](phase-17-evaluation.md) | Merged in #36. Synthetic regression set implemented. Fine-tuning deferred. |
| 18 | [Application management](phase-18-applications.md) | Implemented on this branch. Track status, next steps, dates and notes alongside checklists. |
| 19 | [Email and professor outreach](phase-19-outreach.md) | Manual workflow implemented. Review approved drafts, hand off to a mail client and track contact. Automated per-account delivery requires separate authorization. |
| 20 | [Usage tracking and administration](phase-20-usage.md) | Implemented. Account metering, owner overview, spending reservations and alerts. |
| 21 | [Subscriptions and monetization](phase-21-subscriptions.md) | Paystack Nigeria test passes implemented. Manual renewal only. Live checkout and pricing require business approval. |
| 22 | [Production readiness and scaling](phase-22-production.md) | Readiness checks and operating guidance implemented. Deployment and production load verification remain separate. |
| 23 | [End-to-end testing, security and recovery](phase-23-end-to-end-testing.md) | Local checkpoint reported. Finish account isolation, discovery and recovery journeys, provider failures, reconnects, spending and outreach safeguards. Record fixture and live results separately. |
| 24 | [UX, onboarding and release preparation](phase-24-launch-readiness.md) | Local checkpoint reported. Verify sticky navigation, responsive layouts, onboarding, keyboard and screen-reader use, performance, patched Docker image and release checklist. |
| 25 | [Google registration, sign-in and account linking](phase-25-google-signin.md) | Planned. Preserve password accounts and require proof of ownership before linking. |
| 26 | Student design system and redesign | Planned. Unify public, desktop, mobile and assistant experiences. Retain accessible navigation from Phase 24. |
| 27 | Administrative backend | Planned. Server-side permissions, least privilege, auditable actions, account suspension, session revocation and owner protection. |
| 28 | Administration dashboard and analytics | Planned. Aggregate registrations, active accounts, retention, discovery jobs, source quality, plan status, mail failures and service health. |
| 29 | Advanced AI usage and cost management | Planned. Extend Phase 20 with model trends, configurable alerts, quota diagnostics and reconciliation against provider reports. |
| 30 | Paystack subscription management | Planned. Build on Phase 21 test passes. Verify signed webhooks, deduplicate transactions, reconcile renewals, cancellations, refunds and entitlement expiry. Live charging requires separate approval. |
| 31 | Notification centre and support | Planned. Account-specific inbox, unread state, preferences, deadline reminders, support cases and safe diagnostics. |
| 32 | Installable progressive web app | Planned. Manifest, icons, install guidance, offline shell and updates. Keep private responses out of shared caches. |
| 33 | Android and iOS | Future. Evaluate PWA adoption before committing to native apps. Validate sign-in, deep links, accessibility, notifications and store privacy disclosures. |
| 34 | Public launch and growth | Future. Stage rollout, verify live integrations, recovery and rollback, monitor reliability and measure onboarding with consent. |

## Design and administration direction

Use one GradReach identity with deep green #064E3B, action green #059669, off-white #F8F9F6, white cards, ink #17211D, gold #F4B942 and dark surfaces #101816. Evaluate Plus Jakarta Sans for headings and Inter for body text. Support system, light and dark themes. Verify contrast for each combination.

- Public site and onboarding use the Studyoda and LearnAxis references for a clear three-step journey, real product previews and a direct registration action.
- Desktop takes the Vellum layout as inspiration. Keep opportunities central, navigation collapsible and deadlines and next steps visible. Mobile adapts the travel discovery reference with country, tuition, degree and intake filters, saved cards and accessible bottom navigation.
- Ask GradReach uses the conversational reference with readable source citations and follow-ups. Preserve a consistent theme across devices.
- Administration takes the Saaslu layout as inspiration. Separate the student workspace from user management, usage, discovery, institutions, scholarships, subscriptions, payments, support, email status, security events and settings. Use real metrics, permission checks and audit trails. Exclude private applicant documents and correspondence by default.

## Local checkpoint for Phases 23–24

The owner reported local commits `222aa4c` and `46c2fc5` and a separate uncommitted `fly.toml` edit. The reported run passed 487 tests with 10 skips, 11 MongoDB tests and 25 browser checks. These are local results pending independent verification. The earlier Docker image predates the driver patch.

On the original Windows checkout, preserve the Fly edit. Check `git status -sb` and `git log -3 --oneline`. Push the two checkpoint commits with `git push -u origin codex/phases-23-24` after checking the branch and committed paths. Open a draft PR and keep outstanding checks visible. Reconcile overlapping roadmap edits before merging.

With Docker Desktop running, check `Resolve-DnsName registry-1.docker.io` and `docker pull node:22-bookworm-slim`. If DNS fails, check Docker Desktop proxy and network settings, restart Docker Desktop and retry. Once the pull works, run `docker build --pull -t gradreach:phase-24 .` in the patched checkout. Smoke-test this image with a disposable database. Never substitute the earlier image. Record unfinished accessibility, browser and hosted provider checks separately.
