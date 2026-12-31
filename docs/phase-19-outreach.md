# Phase 19 · Manual professor outreach

1. Review a named professor under Leads & evidence. A lead needs a trusted profile, a reviewed contact and a fetched program page. Missing or uncertain records require source review before proceeding.
2. In Draft review, select an exact research passage and save the draft. Check the linked program and contact when prompted. Confirm the sources separately from draft approval. Review the complete recipient, subject and wording before approving.
3. Under Outreach, resume planning and prepare the eligible queue. Download an approved .eml once. The server rechecks the stored approval fingerprint, trusted sources, recipient, duplicate history, queue state and daily reservation. Unverified hosts cannot export.
4. Open the private file in a compatible mail application. It contains the recipient and the approved message. Use your own account, review it again and send manually that day. Check your Sent folder before confirming in GradReach. Delete local copies when no longer required.
5. Confirm the manual send on the same calendar day in your configured timezone. The stored sent time is the confirmation time. Record replies and set follow-up dates in Outreach. The website sends no messages and never reads your mailbox.

Each released file consumes one account slot against the configured daily limit (maximum five). A handoff stays unconfirmed until explicitly recorded, preventing automatic retries. Lost downloads or expired confirmations require manual reconciliation. An interrupted provider send cannot be confirmed through the manual handoff control. GradReach cannot constrain external mail clients or verify delivery. Live per-account Gmail access and automatic sending remain disabled here.

The disposable MongoDB integration test races eight exports, checks the five-slot limit, denies replay and cross-account confirmation, then records an outcome. Synthetic message tests reject altered drafts and missing evidence. No external mail provider is involved.
