# Paddle checkout and billing

This release adds a Paddle Billing integration. A vetted Paddle seller account is required for live checkout. The seller registration country is still to be decided. Verify supplier eligibility and onboarding before distributing live checkout links.

## Sandbox setup

1. In Paddle sandbox, create Starter, Professional and Business recurring USD monthly prices at 19, 49 and 99 respectively. Set quantity to one. Leave Paddle trials and local price overrides disabled for these products. The app manages its own no-card trial.
2. Set the default payment link in Paddle. Use a page/domain approved for the selected Paddle environment. A checkout link containing `_ptxn` is for Paddle.js. Set the built app’s root URL as the default payment link. The app detects the Paddle transaction query parameter and offers to open checkout. The workspace's billing buttons open the server-created transaction in a Paddle.js overlay.
3. Set `PADDLE_ENV=sandbox`, `PADDLE_PRICE_STARTER`, `PADDLE_PRICE_PROFESSIONAL`, `PADDLE_PRICE_BUSINESS`, `PADDLE_CLIENT_TOKEN`, `PADDLE_API_KEY`, and `PADDLE_WEBHOOK_SECRET` on the backend. Restrict the API key to reading prices and creating transactions and customer portal sessions. Keep the API key and signing secret out of the frontend and archive.
4. Run `npm run db:init` and restart the API. Configure a Paddle notification destination at `/api/paddle/webhook` on the publicly reachable sandbox HTTPS endpoint. Subscribe to subscription created, updated, activated, trialing, past due, paused, resumed and canceled events.
5. As a synthetic owner, open billing. Check displayed USD amounts and Paddle's checkout total, complete a sandbox purchase, verify state after delivery, and open the customer portal to cancel. Verify access through a scheduled cancellation and test read-only status after cancellation takes effect.

## Implemented behavior

- The no-card trial starts from the owner account creation date and runs for 14 days. With Paddle configured, editing becomes read-only after expiry unless billing is active. Reading and approved PDF download remain available. When Gemini is configured, trial allowances permit three operations drafts and two report drafts.
- Server checks active, monthly, fixed USD Paddle prices against the proposed plan catalog. It creates one pending checkout per workspace and reuses a transaction for the same plan. Workspace linkage uses a server-generated checkout reference. Events are authenticated from the raw request, and stale subscription events cannot overwrite newer state.
- The owner can open an authenticated Paddle customer portal session from Billing. Paddle manages payment methods and cancellation in that portal.
- Sandbox and production settings are separate. Leave `PADDLE_ENV` unset to keep billing off in local development. Do not enable production checkout while product scope and provider acceptance are incomplete.

## Known launch gaps

This release has not been verified against the live Paddle service or an actual Paddle sandbox account. Tests use real MySQL with simulated Paddle HTTP responses and signed webhook payloads. A pending checkout without a confirmed transaction needs operator reconciliation. Automated abandonment recovery, re-subscription, plan changes, refunds, subscription drift reconciliation, and automatic billing drift reconciliation are still open. Seat, memory-profile and AI quota enforcement applies when billing is configured. The webhook records billing state but is not a full payment ledger. Verify trial disclosures and statutory/provider refund terms before publishing policies.

- [Paddle supplier country support](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle)
- [Paddle for SaaS](https://developer.paddle.com/get-started/how-paddle-works/saas/)
- [Default payment link](https://developer.paddle.com/build/transactions/default-payment-link/)
- [Paddle webhook signature verification](https://developer.paddle.com/webhooks/signature-verification/)

Public provider review on 2026-12-01 found Paddle’s published standard Checkout rate of 5% plus US$0.50 per transaction. Confirm the account-specific agreement, seller approval, offered price IDs, payout eligibility and legal terms before activating live checkout. [Standard pricing](https://www.paddle.com/pricing) [Master Services Agreement](https://www.paddle.com/legal/terms) [Supplier country restrictions](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle)

If a known pending checkout was canceled in Paddle, use **Clear a canceled checkout** in Billing. The app checks transaction ID, reference and status before clearing it. If the create response failed before a transaction ID was recorded, an operator must reconcile the stored checkout reference in Paddle before editing the billing record. [Paddle transaction lookup](https://developer.paddle.com/api-reference/transactions/get-transaction/)
