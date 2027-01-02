# Student workspace

The signed-in header keeps **Ask GradReach**, **Search activity** (bell) and **Account** within reach. Desktop navigation collapses to labelled icons. Mobile uses a bottom navigation bar and a drawer. New browsers start in Light. Use **Account → Appearance** for System or Dark. Previously saved preferences still apply.

## Search activity

Open the bell to see active and unread recent runs. A stopped search with zero pages scanned means the run recorded no page scans. Open the run for its available diagnostics. This status alone cannot identify a provider, billing or connectivity issue. **Mark all as read** acknowledges finished notices currently in the panel. It preserves search history, results and running work. Reminders and support cases stay in the separate Inbox.

## Ask GradReach

Ask a question from any signed-in screen, select a topic, or choose a result to narrow a follow-up. The assistant checks your saved profile and current reviewed program and scholarship evidence. It can show dated links when sources support an answer. It does not call Gemini, spend search credits or message a professor. Use a new web search to discover sources and review them before asking about eligibility.

The panel keeps the last ten exchanges in memory. Clear chat removes them. Reloading or leaving the signed-in workspace clears them too. A question alone does not automatically select a result from a previous turn. Use **Ask a follow-up** on that result.

## Account access

Under **Profile settings → My account ID** you can see your own internal UUID. Google, email and password login resolve to the same UUID after explicit linking. Profile edits do not change the UUID. A local test account and a production account can have different UUIDs.

The owner is selected by comparing the authenticated session's ID to the server setting `GRADREACH_OWNER_ACCOUNT_ID`. Knowing an ID never authenticates anyone. The administration service also checks the current user's verified email status, suspension and session version. Changing a MongoDB role alone cannot transfer ownership. See [administration](phase-27-29-administration.md) for details.

## Browser examples

These captures use a disposable fixture account without external search credentials. The disabled search button reflects that fixture configuration.

[Desktop discovery](screens/discovery-desktop.png) · [Mobile discovery](screens/discovery-mobile.png) · [Chat](screens/gradreach-chat.png)
