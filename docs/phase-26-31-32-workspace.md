# Student workspace, support and installation

## Phase 26 · Finding a match

See the [workspace walkthrough](student-workspace.md) for chat, search activity and account settings.

The workspace keeps a collapsible desktop sidebar, tablet account menu, mobile drawer and sticky mobile goals. Use **Account → Appearance** to follow the system or choose light or dark. The preference stays in this browser across sign-outs. The local Geist font avoids external font requests. Check contrast with real devices and operating system accessibility settings before release.

**Find matches** uses your profile for web search. Filters narrow the existing results without spending another search. Choose a reported intake or **Within tuition budget**. The latter requires a profile budget, a reviewed annual fee with usable evidence and the same currency. Missing fees and different billing periods cannot establish affordability. Check the source before applying. Ask GradReach keeps each answer with its dated citations and follow-up action.

## Phase 31 · Inbox and support

Open **Inbox & support** at `/inbox`. Updates are calculated on visit. A saved or active opportunity can show a reviewed deadline or personal target from today through seven days ahead in UTC. Submitted applications retain their personal targets. Turning off reminders leaves support updates visible. Read receipts are limited to the last 500 marks per account in `inbox_preferences`. A changed date generates a fresh reminder.

Choose a category to request help. The owner can open **Administration → Support inbox** to review and resolve the oldest 50 open cases. A student sees only their own status. One current case per topic is stored in `support_cases`. Reopening replaces its prior resolution. Diagnostics contain account identifier, category, case reference and timestamps. There is no free-text upload, email delivery or background push.

## Phase 32 · Installation and updates

Use a production build on HTTPS or localhost. Open **Account → Install GradReach** for browser instructions. Check the manifest and both PNG icons, install from Chrome or Edge, or choose Safari's **Share → Add to Home Screen**. Launching opens the protected workspace. Authentication remains required.

The service worker passes document navigation to the network. Failed navigation displays a self-contained offline page with a retry link. API requests, submissions and private responses stay out of service-worker storage. No offline editing or sync is provided. Save changes before choosing **Update GradReach and reload** when a replacement worker is waiting. Check actual installation, update and removal on target devices separately.

## Test locally

Use the [Phase 23 disposable browser setup](phase-23-end-to-end-testing.md). The suite uses Playwright Chromium by default. Set `GRADREACH_TEST_CHROMIUM` only for a trusted alternative local Chromium executable. The OAuth discovery and consent endpoints and mail delivery are fixtures. Use the [Google guide](phase-25-google-signin.md) for a real consent check.
