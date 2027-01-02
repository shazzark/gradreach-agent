# Phase 32C · Administrator two-step verification

The server still resolves the owner by GRADREACH_OWNER_ACCOUNT_ID and checks the current verified, unsuspended account and token version. Enrolling adds a second step for administration, including project-wide usage and the owner’s support inbox. Ordinary student sign-in is unchanged.

## Enable

1. Generate a dedicated key locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep its 64 hex characters in a password manager. Configure GRADREACH_ADMIN_MFA_KEY as a private server secret, identical on every instance. Never commit it, add it to browser variables or include it in logs. It must be separate from AUTH_SECRET.
2. Sign out and back in after upgrading so the session contains a fresh login nonce. If you only use Google, first set a GradReach password using email recovery. Sign back in after resetting.
3. Visit **/admin/mfa**, confirm your password and scan the QR code with an authenticator supporting six digits, SHA-1 and a 30-second period. The manual setup key works too. Enter a current code within five minutes. Setting the server key alone does not enroll anyone.
4. Save the eight recovery codes in a secure location separate from the phone. Each is displayed once and consumed once. Check a fresh login in a private window before closing the original browser.

A valid code unlocks admin access in this sign-in session for 30 minutes. Allow a new 30-second code after setup or a previous sign-in. Time checking accepts adjacent time steps for clock drift and blocks replay. There are six shared setup or challenge submissions per five-minute window across sessions. The HTTP-only proof cookie requires HTTPS on production. Neither a later login nor a reset password reuses this proof.

## Lost device or key

Use one recovery code on the verification screen, then confirm your password and replace the authenticator. A successful replacement invalidates earlier proofs, devices and recovery codes. Do not delete a factor to work around a lockout. If the server key disappears, restore the original key on every machine. If you lose all factors and codes, the interface has no bypass. Arrange a separately authorized account recovery with the service operator and verify control of the deployment and account before any intervention.

## Security and verification

The owner record in admin_factors stores the seed encrypted with AES-256-GCM, a revision, a last accepted counter and digests of high-entropy recovery codes. admin_factor_attempts keeps one rate-limit row per owner. Security event logs use only category, operation, result, owner ID and safe metadata. The qrcode.react dependency renders the QR code locally so enrollment secrets never go to a QR service.

Use a disposable database for test/admin-mfa.integration.test.ts. It covers an RFC vector, enrollment, expiry, session binding, concurrent replay, credential replacement and throttling. Before enabling production, test clock skew, a backup code, replacing a device and restoring a backed-up key in staging.
