# Phase 21 · Plus in Paystack test mode

The Free plan keeps all existing workflows. Plus adds a private calendar download of personal target dates for active applications. The subscription is a manually renewable 30-day test pass. There is no automatic billing, live currency transfer or change to provider budgets.

## Configure a sandbox

Use an isolated test environment with the existing authenticated app and MongoDB. Keep real payment details out of testing.

- `PAYSTACK_TEST_SECRET_KEY` must be a server-side Paystack test secret beginning with `sk_test_`. A live key is rejected. Never use a public Next.js variable.
- `GRADREACH_PLUS_KOBO` sets the test amount in integer kobo. For example, `50000` displays ₦500.00. This example is not a production price.
- `AUTH_URL` is the existing HTTPS app origin, or an HTTP localhost origin for local testing. Paystack returns to `/profile/plan`.

When configuration is absent or invalid, checkout and calendar access are disabled. No webhook or payment callback can grant access by itself.

## Verify a payment

1. Open **Account → My plan** and start test checkout. Use only Paystack test payment details. The server sends a random reference, synthetic address, configured NGN amount and callback URL. It stores one pending checkout per account for 30 minutes.
2. Return and choose **Verify test payment**. The server asks Paystack about the stored reference and checks success, test domain, reference, amount, currency, synthetic customer and payment timestamp. The browser cannot select another account or supply a price or payment status.
3. Add personal target dates in Applications and download the calendar. It excludes paused, withdrawn, unsuccessful and rejected records and private notes. Treat the calendar as private. Re-export after changes.
4. Access expires 30 days after payment. Re-verification cannot extend it. A new checkout is available after expiry. An abandoned checkout can be replaced after 30 minutes.

The `test_subscriptions` collection holds account IDs, pending reference details and/or expiry. No card numbers or raw payment responses are stored. Run the disposable Mongo suite for simulated provider responses, duplicate attempts, isolation, expiration and rejection cases. No real Paystack request is made by those tests.

Before live monetization, decide pricing, tax, refund and cancellation policies. See [Phase 30](phase-30-paystack.md) for signed test notifications and transaction history. A production reconciliation process and financial audit trail still require review. Review retention, disclosures and payment-provider obligations. Live billing needs separate approval and code changes.
