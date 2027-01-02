# Phase 32C · Request diagnostics

The production Node launcher generates a fresh request ID, returns it as `X-Request-Id`, and shares it with operations through AsyncLocalStorage. It groups dynamic paths into fixed route labels and skips health probes, the favicon and Next.js asset traffic. Local `next dev` does not install the launcher wrapper. Use the compiled server for end-to-end investigation.

Open the administration request log and filter by request ID to see the recorded steps. A transport success means the HTTP status was below 400. A completed HTTP response can still contain a failed operation, such as a server action redirecting to recovery. Missing events or missing user IDs are inconclusive. Unauthenticated traffic can lack an account, and administrative or security records can identify an affected account without establishing who attempted the action. Prefetches and automatic client polls are requests too.

Only bounded operation labels, status, timestamps, generated identifiers, duration, HTTP code, model, token counts and estimated cost are recorded in `monitor_events`. The database removes events after 30 days using a TTL index. Index cleanup is asynchronous. Usage estimates are in micro USD and absent when unpriced. The Gemini event ID is the matching research usage ID. Existing operational records such as billing, account audit and discovery history have independent lifecycles. No request bodies, private URLs, code values, IP addresses, chat text or provider responses belong in the monitoring collection.

Operational event categories include HTTP requests, authentication and account protections, delivery to the mail provider, research calls, application actions, workspace updates, extraction jobs and Socket.IO connection failures. A successful mail event means the provider accepted the request. Inbox delivery remains unconfirmed. Failures writing telemetry do not override application results. A database outage may prevent writing its own incident, so retain external health checks and Fly logs.

## Google sign-in

- `google_link_required` means the verified Google address matches an existing account that has no Google link. Sign in with its password and explicitly link the same Google account under Profile.
- `google_identity_unverified` means the verification or stable subject checks failed. Do not override them.
- `account_suspended` means an administrator must review access.
- `google_link_expired` means the stored ticket expired. Start a fresh link from Profile. If the browser cookie has already disappeared, a normal sign-in can report `google_link_required` instead.
- `google_link_invalid` or `google_identity_conflict` means the link or identity checks could not establish a safe match.
- `database_failure` indicates a driver error. Check MongoDB connectivity and server logs. `authentication_unavailable` is a general service failure without an established cause.

The public site only gives linking guidance after a verified Google identity or a linking attempt. For OAuth transport failures such as `invalid_client`, use [the client configuration checklist](phase-25-google-signin.md).
