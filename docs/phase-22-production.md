# Phase 22 · Production readiness and scaling

## Before releasing

Use the [Fly deployment runbook](deployment-fly.md) for the web-only configuration. Build both outputs from the same commit. The preflight runs from the compiled server output, including inside the runtime image. It uses the current process environment and does not load a local .env file. Run it in a protected shell with the intended production settings.

```powershell
npm run build
npm run build:server
npm run ops:preflight
```

Preflight reports fixed categories, warnings and a database probe state. It exits nonzero for invalid settings. The default performs no network requests, writes, mail delivery or Gemini calls. It checks production mode, port format, disabled operational flags, matching HTTPS origins, trusted host configuration, session secret length, a dedicated MongoDB database with TLS, mail sender and key syntax, Gemini settings, owner ID format and the spending policy when configured. It warns if owner access or spending limits are unconfigured. Review warnings before allowing paid traffic. For Fly the application port must match `internal_port` (3000).

On an authorized operator machine, `npm run ops:preflight -- --ping` also tests the configured Mongo database after configuration passes. It performs a ping only. A successful ping cannot establish index permissions, data integrity, mail deliverability, Gemini quota, DNS correctness or billing readiness. Separately verify Resend sender-domain ownership and allowed recipients, Gemini model and grounding availability, and the limits in [usage settings](phase-20-usage.md). Keep subscriptions in test mode until approved.

## Runtime behavior

- `GET /api/health` is public and uncached. A successful MongoDB ping returns HTTP 200 and `{"ok":true}`. Failure returns 503 and `{"ok":false}`. Both set `X-Robots-Tag: noindex, nofollow`. The command has a three-second deadline and the HTTP handler bounds the full check to six seconds, below Fly's ten-second check timeout.
- Auth, workspace and health requests share a connection promise in each Node runtime. Each request creates its own account-scoped repositories after session verification. One connection failure clears the cached promise for a later retry. Restart after changing the URI or selected database. The launcher closes the shared pool on shutdown.
- Budget Mongo connections per replica set member. Each Node runtime can use up to ten web connections per server plus up to eight for live updates and additional driver monitoring sockets. Include separate workers, tests, additional runtime contexts and overlapping old and new machines when sizing Atlas capacity. Monitor pool waits, rejected requests and database CPU before increasing replicas.

## Scale and recover

1. Capture a backup and restore it into an isolated environment to test recovery. Verify account isolation and indexes with two synthetic users. Keep credentials, OTPs, private records and raw provider responses out of logs.
2. Confirm the image starts without a compiler. Check health and an anonymous redirect to login, sign in, run a synthetic workspace flow, then sign out. Test the configured domain and Fly origin independently. Validate that cross-account URLs cannot expose another user's data.
3. Scale web machines gradually against a shared Mongo database with the same session secret, authenticated origin and usage configuration. Keep the same compiled image across replicas to align Next server actions. Do not multiply scheduler processes with web machines.
4. Socket.IO uses WebSocket-only transport and reads durable runs from Mongo. One socket stays on one replica. Each replica runs its own reader per account and token version while connected, normally every 1.5 seconds. Multiple replicas can multiply read load for users with multiple tabs. There is no distributed broadcast adapter. Keep secure WebSocket upgrades enabled and use the existing HTTP polling fallback if upgrades fail. Test reconnects across machine restarts, revoked sessions and mixed tabs. Reassess routing and a distributed adapter before adding cross-machine broadcasts or Socket.IO long polling.
5. Compare request latency, error rate, memory, Mongo connections, live reconnects and missing job updates against the single-machine baseline. Stop expansion if service degrades. Drain the problem replica and restore the prior known-good image and compatible settings. Check database compatibility before reverting code. Never reset production records as a rollback step.

Local tests exercise the bounded probe, shared pool, request isolation and configuration validation. Hosted failover and sustained concurrency still need verification in a staging environment.
