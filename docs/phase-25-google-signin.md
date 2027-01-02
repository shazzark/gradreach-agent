# Phase 25 · Google registration and sign-in

**Implemented for local testing.** Auth.js uses the existing routes at `/api/auth/[...nextauth]`. Both OAuth credentials are required. Live Google consent and cancellation still require a browser with a configured test client.

## Prepare a local OAuth client

1. Sign in to [Google Cloud Console](https://console.cloud.google.com/) with a project administrator account. Select the GradReach project or create a dedicated development project. A Gemini API key or a Gmail desktop client cannot substitute for a web OAuth client.
2. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview). If prompted, choose **Get started**. Under **Branding**, enter GradReach, a support email and developer contact. Use your own contact information.
3. Under **Audience**, choose **External** for students using personal Google accounts. Keep the project in Testing and add your own Google account and any authorized testers under Test users where available.
4. Under **Data Access**, request only OpenID Connect identity scopes `openid`, `email` and `profile`. Gmail, Drive, Contacts and offline mailbox access are unnecessary.
5. Under **Clients → Create client**, select **Web application**. Name it GradReach Local. Under **Authorized redirect URIs**, add exactly `http://localhost:3000/api/auth/callback/google`. For a server-side Auth.js redirect flow the JavaScript origin is optional. If using a Google browser SDK, add `http://localhost:3000` as an origin without a path.
6. Choose **Create** and save the client ID and client secret in a password manager. Keep downloaded credentials outside the repository. Never paste secrets into chat, screenshots, issues or a PR.
7. In the repository root, edit the ignored `.env.local` without overwriting existing settings. Set the values below. Preserve the existing strong `AUTH_SECRET` and local MongoDB configuration. For a new installation generate a separate random secret of at least 32 bytes. Never reuse a production database for development.

```dotenv
AUTH_URL=http://localhost:3000
AUTH_GOOGLE_ID=replace-with-local-client-id
AUTH_GOOGLE_SECRET=replace-with-local-client-secret
```

Use server-only variables. Check `git check-ignore .env.local` before saving secrets. If a different port or hostname is used, change both the registered redirect URI and AUTH_URL to match exactly.

## Sign-in and linking

Restart GradReach after editing credentials. On a local disposable database with test mail delivery, open `/signup` or `/login` and select the Google logo below the primary button. Consent with an authorized test user. A new user should see workspace onboarding and receive a single welcome message without another PIN. A returning user should see the same workspace. Check that cancelling returns to sign-in, and that leaving either client variable empty hides the button. Never record callback query strings in proxy or request logs.

Auth.js checks state, PKCE and nonce. Only a verified address with a matching stable Google subject is accepted. A sparse unique `users.googleSubject` index and the existing unique email index protect simultaneous registration. New accounts receive the ordinary user role. OAuth credentials and provider tokens are excluded from user records. Both sign-in methods recheck the local account and token version for each session. Suspended users lose access, including live updates.

Existing accounts cannot be linked by matching email alone. Sign in by password, open **Profile settings → Google sign-in**, confirm your current password and select **Link Google account**. Choose the same verified email within five minutes. The one-use link ticket requires the active account and matching session version. A changed Google address, duplicate identity or expired ticket fails closed. Gmail mailbox permissions remain separate.

To disconnect, confirm the password and select **Unlink Google and sign out**. All sessions are revoked. For Google-only accounts, use **Set a password** and verify the emailed recovery code before unlinking the last sign-in method.

## Verification

`node --experimental-strip-types --test test/google-signin.test.ts` checks configuration and claims. The disposable account suite in `npm run test:mongodb` checks concurrent registration, welcome delivery with a test adapter, collision, linking, expiration, replay, unlinking, suspension and revocation. Live consent and hosted redirects are separate manual checks.

## Prepare production separately

Use a separate production project and web client. If the production origin remains `https://gradreach-agent.fly.dev`, register `https://gradreach-agent.fly.dev/api/auth/callback/google`. For a custom domain use its actual HTTPS origin instead. Match Fly AUTH_URL and preserve AUTH_SECRET and AUTH_TRUST_HOST. Store production client values only in the hosting secret manager after approval. Avoid changing Fly secrets during setup because that may restart machines.

Configure the public homepage, privacy and terms links, support contact and any authorized-domain ownership checks Google requires. Use a domain you control if verification is required. Complete applicable branding checks and publish for external users only after testing. For redirect_uri_mismatch, compare the exact scheme, domain, port, path and trailing slash against the client selected for that environment.

[Google web OAuth guide](https://developers.google.com/identity/protocols/oauth2/web-server) · [Auth.js Google provider](https://authjs.dev/getting-started/providers/google)

## Diagnose a Configuration redirect

The public error hides several OAuth failures. On Fly the authorized redirect URI is exactly `https://gradreach-agent.fly.dev/api/auth/callback/google`. Keep `AUTH_URL=https://gradreach-agent.fly.dev` and `AUTH_TRUST_HOST=true` behind the trusted proxy. Keep the same strong `AUTH_SECRET` on every instance. Confirm that `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` belong to the same enabled web client.

Run `fly logs -a gradreach-agent` while trying once in a new private window. Read only the category following `[account] auth_provider_failed`. Never share callback URLs with query strings, raw logs, tokens or secrets.

- `invalid_client` points to client credentials. `redirect_uri_mismatch` means compare the exact callback origin and path.
- `InvalidCheck` means check state, nonce or PKCE cookies, secure forwarding, origin and secret consistency. `invalid_grant` can indicate a reused or expired authorization code.
- `UntrustedHost` and `MissingSecret` indicate server settings. Generic callback errors alone cannot identify a credential problem.
- Existing password users should sign in with their password and explicitly link Google under Profile. Matching an email alone never links accounts.
