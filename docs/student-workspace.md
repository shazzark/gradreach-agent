# Student workspace

The signed-in header keeps **Ask GradReach**, **Search activity** (bell) and **Account** within reach. Desktop navigation collapses to labelled icons. Mobile uses a bottom navigation bar and a drawer. New browsers start in Light. Use **Account → Appearance** for System or Dark. Previously saved preferences still apply.

## Search activity

Open the bell to see active and unread recent runs. A stopped search with zero pages scanned means the run recorded no page scans. Open the run for its available diagnostics. This status alone cannot identify a provider, billing or connectivity issue. **Mark all as read** acknowledges finished notices currently in the panel. It preserves search history, results and running work. Reminders and support cases stay in the separate Inbox.

## Ask GradReach

Open [Ask GradReach](phase-32b-chat.md) anywhere in the workspace. Ask normally for guidance. Start with “Saved sources only:” for reviewed records or “Search the web for …” for fresh sources when configured. History restores previous conversations. Delete chat removes one conversation after confirmation.

## Account access

Under **Profile settings → My account ID** you can see your own internal UUID. Google, email and password login resolve to the same UUID after explicit linking. Profile edits do not change the UUID. A local test account and a production account can have different UUIDs.

The owner is selected by comparing the authenticated session's ID to the server setting `GRADREACH_OWNER_ACCOUNT_ID`. Knowing an ID never authenticates anyone. The administration service also checks the current user's verified email status, suspension and session version. Changing a MongoDB role alone cannot transfer ownership. See [administration](phase-27-29-administration.md) for details.

## Browser examples

These captures use a disposable fixture account without external search credentials. The disabled search button reflects that fixture configuration.

[Desktop discovery](screens/discovery-desktop.png) · [Mobile discovery](screens/discovery-mobile.png) · [Chat](screens/gradreach-chat.png)

[Desktop sign-in](screens/login-desktop.png) · [Mobile signup](screens/signup-mobile.png)
