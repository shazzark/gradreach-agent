# Phase 18 · Application management

Start a checklist from **Find matches** or **Saved**. In **Applications**, choose a status, add a personal target date, next step and private notes, then select **Save application details**. You can update an existing submission directly or correct a status recorded in error.

- Personal targets sort first in date order and use UTC calendar days for overdue and today indicators. They never replace the official deadline. The upcoming deadlines filter uses the source date.
- Filter by status to review preparation, submissions, interviews, waitlists, offers, accepted offers, unsuccessful applications or withdrawals. A personal next step takes priority over the suggested action.
- Checklist completion does not record submission. Once you record a later stage, the checklist handoff stops prompting submission. Apply and verify decisions directly through the provider.
- Pause returns the record to Saved. Resume restores checklist progress and application details. Clear notes and save to remove them. Avoid secrets, payment information and identity documents.
- Only signed-in users can edit their own active plans. The server validates dates, stages, a 160-character next step and 2,000-character notes. A stale edit cannot overwrite a newer revision. Older checklists default to Preparing.
- Application details live in the account-scoped MongoDB journey record. They do not modify official evidence, trigger messages, submit applications or enter Gemini prompts.

Run the application plan unit tests and the disposable MongoDB integration suite to verify account boundaries, stale edits, note removal and pause/resume.
