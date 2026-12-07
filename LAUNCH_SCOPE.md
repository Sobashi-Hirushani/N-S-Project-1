# Public launch scope

The Webcopy provided the base offer and page direction. The implemented public Product, Pricing and Policies pages use the supplied copy's structure and describe the implemented workflows.

| Plan | Monthly base price | Memory profiles | AI operations drafts | AI report drafts | Seats |
| --- | --- | --- | --- | --- | --- |
| Starter | US$19 | 1 | 15 | 10 | 1 |
| Professional | US$49 | 5 | 60 | 40 | 5 |
| Business | US$99 | Unlimited | Shared monthly allowance | Shared monthly allowance | 15 |

Business includes 200 total AI drafts per UTC calendar month by default. The installation can configure the shared allowance with `BUSINESS_MONTHLY_AI_LIMIT`. The pricing and billing screens display the active allowance.

Billing supports a 14-day no-card trial and owner access to Paddle Checkout and its cancellation portal. Imports support bounded CSV, XLSX and text PDF. The package documents current size and layout limits in [RELEASE.md](RELEASE.md). Those limits are more conservative than the larger uploads proposed in Webcopy.

For publicly accepting subscriptions, verify seller onboarding, payout eligibility, checkout terms and applicable refund rights in the actual Paddle account. Check account recovery delivery and Gemini's commercial data terms for the configured provider projects. The source archive includes no production credentials and was verified with a local MySQL database and simulated provider traffic.
