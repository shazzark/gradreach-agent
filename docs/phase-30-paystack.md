# Phase 30 · Paystack test pass management

Use [the Phase 21 sandbox configuration](phase-21-subscriptions.md). In the **test** Paystack dashboard only, set the webhook URL to the HTTPS test origin followed by `/api/paystack/webhook`. Never use live credentials or customer cards. This feature remains disabled without valid test settings.

## Lifecycle

- Each checkout reserves a new server-generated reference for one account for 30 minutes. Manual verification and a signed `charge.success` notification both require independent server verification with Paystack before granting access. Concurrent deliveries compete for the same pending reference in one atomic MongoDB update.
- Plus ends 30 days from the verified payment time. Calendar export remains available to every signed-in account. After expiry, start a fresh checkout to renew. There are no automatic debits or recurring provider subscriptions.
- Under **My plan**, confirm cancellation to immediately end a pending checkout or a verified test pass. This terminates local access only. It does not invalidate a previously opened provider URL or initiate a refund. An older pass created before Phase 30 lacks a stored transaction reference and expires normally.
- A signed `refund.processed` with a matching `transaction_reference` or `transaction.reference` ends the pass, including for partial refunds in this sandbox. A refund received before verification clears the pending checkout. Late notifications cannot restore access or revoke a newer pass.
- The account's `test_subscriptions` document records verification, cancellation and refund transitions by reference and timestamp. No raw webhook payload or payment method is persisted.

## Verification

The webhook verifies the SHA-512 HMAC of up to 64 KiB of raw bytes with the test secret before parsing. It returns 404 while disabled, 401 on invalid signatures, 400 on malformed JSON, 413 on oversized bodies and 503 on operational failures. Unrelated signed events and duplicates receive 200.

Run `npm test` and the disposable `npm run test:mongodb` suite. Signed fixtures and simulated provider responses cover duplicate delivery, rejected receipts, renewal, cancellation, refund ordering and expiry. Check the actual Paystack test dashboard separately for webhook delivery and refund payload compatibility before rollout. If delivery was missed, use **Verify test payment** within the checkout window. Outside that window review the test transaction in the provider dashboard. No automatic recovery of missed refunds, production billing or recurring plans is included.
