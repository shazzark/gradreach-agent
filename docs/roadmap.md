# GradReach roadmap

Web release order: 32E for private testing, then 34 for public launch. Phase 33 is optional. Start independent algorithm development after publication.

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
| 23 | [End-to-end testing, security and recovery](phase-23-end-to-end-testing.md) | Merged in #39. Disposable browser and MongoDB verification passed. Hosted provider and recovery checks remain separate. |
| 24 | [UX, onboarding and release preparation](phase-24-launch-readiness.md) | Merged in #39. The patched container and keyboard navigation passed local checks. Complete the broader accessibility and screen-reader review. |
| 25 | [Google registration, sign-in and account linking](phase-25-google-signin.md) | Implemented with explicit password-confirmed linking. Verify live consent and callbacks. |
| 26 | Student design system and redesign | [Workspace changes](phase-26-31-32-workspace.md) include system, light and dark appearance, intake and budget filters, onboarding and cited answers. Full contrast and device review pending. |
| 27 | Administrative backend | [Owner controls](phase-27-29-administration.md) include suspension, session revocation, self-protection and audit history. |
| 28 | Administration dashboard and analytics | Implemented owner-only analytics for accounts, retention, discovery, sources, support, test plans and mail failures. |
| 29 | Advanced AI usage and cost management | Implemented monthly model trends, configurable dashboard warnings, quota diagnostics and manual provider total reconciliation. |
| 30 | Paystack subscription management | [Test-mode passes](phase-30-paystack.md) support signed webhook processing, deduplication, manual renewal, cancellation, refund events and expiry. Verify sandbox delivery separately. |
| 31 | Notification centre and support | [Inbox](phase-26-31-32-workspace.md) includes per-account read state, optional reminders and category-based support with owner resolution. |
| 32 | Installable progressive web app | [PWA](phase-26-31-32-workspace.md) includes install guidance, icons, offline recovery and worker updates. Verify installation on physical devices. |
| 32B | [Ask GradReach](phase-32b-chat.md) | Account history, local answers, Gemini and explicit web grounding. Live provider checks pending. |
| 32C | [Owner monitoring and diagnostics](phase-32c-monitoring.md) | Request and account investigation, service drilldowns, incidents, reports, Telegram, external health probe and optional owner MFA. Live validation pending. |
| 32D | Advanced spending controls | Deferred until after publication. Keep existing usage protections. |
| 32E | [DeepSeek and Brave web beta](web-beta.md) | Implemented for testing. Provider access and the live student journey need verification before sharing. |
| 33 | Android and iOS | Future. Evaluate PWA adoption before committing to native apps. Validate sign-in, deep links, accessibility, notifications and store privacy disclosures. |
| 34 | Public launch and growth | Future. Stage rollout, verify live integrations, recovery and rollback, monitor reliability and measure onboarding with consent. |
| 35 | Provider architecture review | After publication, use beta evidence to evaluate quality, reliability, portability and costs. Provider selection moved forward to 32E. |
| 36 | Academic crawler | Crawl permitted official sources with rate limits, robots rules and provenance. |
| 37 | Academic database | Deduplicate institutions, programs, professors and funding records with source history. |
| 38 | Independent search | Index public records and benchmark retrieval against known academic queries. |
| 39 | Matching algorithms | Extend Phase 15 rules with explainable ranking and explicit handling of missing evidence. |
| 40 | Source verification | Check changed, expired and conflicting information. |
| 41 | Independent answers | Answer from indexed evidence with citations and abstain when unsupported. |
| 42 | Self-hosted model experiments | Measure quality, privacy, latency and cost. |
| 43 | Specialized ranking | Evaluate consented examples against deterministic baselines. |
| 44 | Training decision | Revisit Phase 17 only if measured improvements justify training. |


## Design and administration direction

Use one GradReach identity with deep green #064E3B, action green #059669, off-white #F8F9F6, white cards, ink #17211D, gold #F4B942 and dark surfaces #101816. Evaluate Plus Jakarta Sans for headings and Inter for body text. Support system, light and dark themes. Verify contrast for each combination.

- Public site and onboarding use the Studyoda and LearnAxis references for a clear three-step journey, real product previews and a direct registration action.
- Desktop takes the Vellum layout as inspiration. Keep opportunities central, navigation collapsible and deadlines and next steps visible. Mobile adapts the travel discovery reference with country, tuition, degree and intake filters, saved cards and accessible bottom navigation.
- Ask GradReach uses the conversational reference with readable source citations and follow-ups. Preserve a consistent theme across devices.
- Administration takes the Saaslu layout as inspiration. Separate the student workspace from user management, usage, discovery, institutions, scholarships, subscriptions, payments, support, email status, security events and settings. Use real metrics, permission checks and audit trails. Exclude private applicant documents and correspondence by default.
