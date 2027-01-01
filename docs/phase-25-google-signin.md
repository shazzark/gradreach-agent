# Phase 25 · Google registration and sign-in

**Planned integration.** The Phase 22 release has Auth.js handlers at `/api/auth/[...nextauth]` and an empty provider list. Credentials alone cannot enable Google sign-in. The following callback and variable names are the Phase 25 contract.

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

## Implementation and acceptance

- Add Auth.js Google and a Continue with Google action on signup and login. Keep email/password login, verification, recovery, sign-out and session revocation. Hide the option if configuration is incomplete.
- Use the provider's validated OIDC flow and state, PKCE and nonce protections as appropriate. Require verified email and a stable Google subject. Store a unique provider/subject mapping to the existing internal account UUID. Resolve that mapping before the current JWT callback checks accountId and tokenVersion. Never derive administrative access from Google claims.
- First-time verified users receive one account, one welcome email and profile onboarding without another email PIN. Returning users reach their own workspace. Do not merge by email alone. Require an authenticated, recently reverified existing account and explicit consent to link or unlink. Block removing the final login method. Keep Gmail authorization separate.
- After implementation restart with `npm run dev`. Test signup, repeat login, identity collisions, concurrent callbacks, cancellation, revoked sessions, missing configuration, account isolation and existing password recovery. Verify no provider tokens, OAuth codes or personal data appear in logs. Use a local test database and a test mail adapter.

## Prepare production separately

Use a separate production project and web client. If the production origin remains `https://gradreach-agent.fly.dev`, register `https://gradreach-agent.fly.dev/api/auth/callback/google`. For a custom domain use its actual HTTPS origin instead. Match Fly AUTH_URL and preserve AUTH_SECRET and AUTH_TRUST_HOST. Store production client values only in the hosting secret manager after approval. Avoid changing Fly secrets during setup because that may restart machines.

Configure the public homepage, privacy and terms links, support contact and any authorized-domain ownership checks Google requires. Use a domain you control if verification is required. Complete applicable branding checks and publish for external users only after testing. For redirect_uri_mismatch, compare the exact scheme, domain, port, path and trailing slash against the client selected for that environment.

[Google web OAuth guide](https://developers.google.com/identity/protocols/oauth2/web-server) · [Auth.js Google provider](https://authjs.dev/getting-started/providers/google)
