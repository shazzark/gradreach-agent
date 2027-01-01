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
| 23 | [End-to-end testing and bug fixing](phase-23-end-to-end-testing.md) | In progress. Record executed fixture, MongoDB and browser checks, confirmed fixes, and explicit skips. Live providers and delivery require separate authorization. |
| 24 | [Product and launch readiness](phase-24-launch-readiness.md) | In progress. Audit pages, onboarding, accessibility, responsive design, local performance and compiled startup. Staging and live rollout remain separate. |
