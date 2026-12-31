# Phase 14 · Profile-based web search and live results

## Applicant journey

1. Save the countries, academic fields and research interests you want to use in Profile. Keep identifiers and private notes out of these fields. The website sends search terms to Gemini with Google Search. It does not send the entire applicant record.
2. Use Find matches for MSc programs, scholarships and graduate schemes. Use Find professors for supervision. Select a profile country and run a fresh search. Filters on existing matches only change what is visible. A search never consumes a pasted URL list or asks you to choose a provider.
3. Watch the progress notice from any signed-in page. Open results, check the date and original source, and compare opportunities. A completed search can have zero matches. A search failure has its own guidance. Dismissal hides a notification across sessions without deleting results.
4. Start a checklist for a promising match. Verify deadlines, eligibility, documents and instructions. After preparation, follow the source to submit directly to the institution. Checking every box does not submit an application. Unverified pages need independent confirmation before sharing documents or paying fees.

## Discovery rules

The account website and account discovery scheduler require `GEMINI_SEARCH_API_KEY`. Set `GEMINI_SEARCH_MODEL` to the exact grounding-capable API ID available to that project. The web default is `gemini-3.5-flash`. Model availability and free grounding quota have not been verified. A Brave key by itself cannot enable web search. Legacy standalone professor CLI tools keep the earlier provider choices. Existing saved opportunities and earlier run history are retained.

Professor discovery uses open-web mode even if an older form submits a different mode. Each program sweep makes up to three searches per country for up to five profile countries, sharing the existing 20-request daily budget. Sources come from Gemini citation metadata. Independent HTTPS checks, bounded fetches, content checks, relevance and country checks precede storage. The reviewed host list is used after discovery to establish evidence trust. An unfamiliar source can appear for investigation with uncertainty that blocks approval. No search initiates outreach.

## How delivery works

The compiled Node entry hosts Next and Socket.IO on the same port. The two new runtime dependencies provide the server and browser transports. Use `npm run build`, `npm run build:server`, then `npm start` for production-like checks. Standard `npm run dev` has HTTP fallback only. Keep background workers separate.

- The WebSocket handshake checks the exact canonical origin and decrypts the secure Auth.js session cookie. The server verifies the account and token version, including after reconnect, and rejects client identity claims. Logout, expiry and password reset invalidate delivery. Only tabs of the same account and version share a reader.
- MongoDB run records are the durable source of truth. Each web replica checks snapshots about every 1.5 seconds per connected account. The latest 20 runs plus up to 20 active runs are eligible. Intermediate events may coalesce. The client requests a fresh snapshot on reconnect with jittered backoff and ignores stale transitions. An unavailable socket falls back to authenticated three-second polling while searches are pending or active. An idle disconnected tab checks again on focus or network recovery.
- The socket carries opaque IDs, run type, status, stage, sequence, counts and unread state. Names for new matches are retrieved separately over an authenticated account-scoped HTTP route. Read receipts are stored on the owned run. No provider response, credential, search query or application profile is broadcast.
- Verify behind Fly with two signed-in accounts. Confirm a successful WebSocket upgrade to `/socket.io/`, a 401 from anonymous `/api/live-runs`, a private snapshot after sign-in, updates in a second tab and persisted dismissal after reload. Block WebSocket traffic and repeat with a controlled fixture. Refresh and reconnect must never spend a search.

## Deferred reporting

See [Phase 20](phase-20-usage.md) for the per-user usage view and separate owner view. Track search requests by provider, Gemini input and output tokens when reported, grounding charges, remaining budgets, availability and spending alerts. Brave search requests are a separate billing unit. Do not infer token counts from result counts. No new billing or administrative permissions are introduced here.

## Local verification record

- TypeScript, the Next production build and the compiled server build passed. The default suite passed 429 tests with four opt-in skips. Both tests in the separate disposable MongoDB 7 suite passed.
- A Socket.IO client test covered two accounts, two tabs, invalid origin, missing or expired credentials, forged account selection, revocation and reconnect. A separate process wrote a fixture run to MongoDB and observed progress and completion through the production server, followed by an HTTP read receipt.
- Chromium at 390 pixels exercised both search buttons against simulated Gemini responses. One professor request and three opportunity requests omitted site filters. With WebSockets blocked, the browser received the terminal state via polling and dismissal survived reload. A connected client reloaded an identical snapshot after server restart without issuing a provider request.
- Live Gemini access, actual match yield and Fly upgrade forwarding still need separate verification. No deployment or paid API call was performed.
