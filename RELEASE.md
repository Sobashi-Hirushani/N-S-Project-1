# ScribeOps 1.0.0

The release includes the public product, pricing and policy pages, workspace accounts and team access, Business Memory, template drafting, an optional Gemini drafting path, report imports, human approval, white-label PDF exports, account data controls and Paddle billing configuration.

## Run locally

Use Node.js 24 and MySQL 8.4. Run `npm ci`, provide `DATABASE_URL` and `APP_ORIGIN`, run `npm run db:init`, then `npm run api`. For local development, run `npm run dev` in another terminal and open its URL. Use `?site=product` for the public screens, or `?workspace=1` for sign-in. See [STAGING.md](STAGING.md) for concrete setup and database TLS guidance.

A production build uses `npm run build` and serves the output from the Node API. `SHOW_PUBLIC_HOME=1` sends root visits to the product page. Set `NODE_ENV=production`, an exact HTTPS application origin and the host's assigned port. Validate DNS, HTTPS, backups and privacy settings on your own host before opening the service publicly.

## Feature configuration

- **Billing:** `PADDLE_ENV` is optional, and the app can run locally without any Paddle account details. [PADDLE.md](PADDLE.md) covers sandbox and live settings. No live Paddle checkout or deployment was performed.
- **Drafting:** Local templates are available immediately. Set `GEMINI_API_KEY` and `GEMINI_MODEL` only for a project whose commercial data terms you have verified. Gemini is an explicit per-draft choice and will send the brief and any selected memory to Google. Leave both values unset for a local-only installation. AI drafting uses the plan quotas, with paid allowances resetting by UTC calendar month. The release tests validate response handling against simulated Gemini responses.
- **Recovery:** Set `SMTP_URL` and `MAIL_FROM` to enable email delivery. Recovery tokens are hashed, single-use, expire after 30 minutes and invalidate old sessions. Tests use a simulated mail sender.
- **Imports:** Supports metric/value CSV, first-sheet values-only XLSX and selectable-text PDFs with comma-separated metric/value rows. Limits are two megabytes per request, 1,000 metric rows and ten PDF pages. CSV content and projected metric rows are capped at 64 KB. Scanned or arbitrarily formatted PDFs are outside the supported layout. Inputs are parsed temporarily and not retained as attachments.
- **Documents:** The owner reviews and approves the saved text before PDF export. Configurable white-label output supports a custom name, contrast-checked accent and PNG logo where the plan permits. PDF uses the bundled Latin font.
- **Teams and data:** Owners share one-use invitation codes directly with invitees. Seat and memory-profile limits apply when paid billing is configured. The account export includes owned workspaces, notes, profiles and document text. Account deletion removes owned workspaces and revokes membership, with a billing guard for unresolved subscriptions.
- **Public copy:** Product, pricing and policy pages describe the implemented experience and planned base prices. They avoid guarantees about vendor data handling, infrastructure encryption and refund rights that require operator evidence and provider review.

See [QA_REPORT.md](QA_REPORT.md) for test results and operating limits.

## 1.0.1 safety corrections

Run `npm run db:init` before starting the updated API. It creates email-verification and pending AI reservation tables and adds three indexes to existing installations. Existing accounts can still sign in and use workspace documents, local templates and account controls. Gemini drafting and new checkout require verification. Password recovery and the billing portal remain available to existing accounts.

Set `SMTP_URL` and `MAIL_FROM` to send verification codes. In isolated development, set `NODE_ENV=development` and `DEV_EMAIL_CAPTURE_DIR` to a private directory outside the repository to capture verification messages. Each code expires after 30 minutes and successful confirmation invalidates it. Keep capture files out of logs, backups and checkpoints.

`BUSINESS_MONTHLY_AI_LIMIT` defaults to 200 shared drafts per workspace per UTC calendar month. Set it to an integer from 1 through 999999. The same cap applies when Paddle is disabled. Paid Starter and Professional quotas and plan prices retain their existing values. Pending requests reserve capacity for up to two minutes. Successful Gemini output records usage and a provider or validation failure releases its reservation.

The authenticated document list uses 25-item pages with literal title search and optional type and status filters. Typed imports use `metric,value,type,unit`. Supported types are `additive`, `non-additive`, `rate`, `ratio`, `average` and `unique-count`. Only additive rows with compatible labels and matching units can be combined. Legacy `metric,value` imports can repeat clicks, impressions, orders and conversions. Other metrics need one row or an explicit additive type and unit. Use Excel text cells for decimals that exceed Excel's numeric precision.

## 1.1.0 workspace foundation

The authenticated workspace starts at `?workspace=1` and supports deep links such as `?workspace=1#documents`. Configure a public support address with `VITE_SUPPORT_EMAIL` before building. The demo still uses labeled synthetic data. The dashboard uses tenant-scoped saved documents. See [DESIGN_COVERAGE.md](DESIGN_COVERAGE.md) for screen coverage and pending later work.

## 1.2.0 Business Memory

Run `npm run db:init` when upgrading. Existing profiles appear under General with their original notes. Workspace owners can create or edit company, department and client profiles. Drafting accepts workspace guidance and up to three selected profiles, lists applied context in the preview, and leaves saved profile content untouched. Gemini is optional and receives selected context only when explicitly chosen.

## 1.3.0 guided operations drafting

Run `npm run db:init` on upgrade to create the document guide table. Guides save typed inputs on Continue, Back, and Save progress. Reopen the document to recover its last saved step. Compile with a template or the configured Gemini provider, inspect selected context and append the candidate to the editable document. Owner approval and PDF controls continue to operate on the saved document. Account data export includes owned document guides.

## 1.4.0 client reporting

Run `npm run db:init` to create the structured report table. Start a client report draft, select a saved client or enter a client name, and identify period dates and data sources. Enter metrics directly or import CSV, XLSX or selectable-text PDF. Google mappings use one CSV summary row with supported headings. Comparison results distinguish missing values, percentage points and undefined relative changes for zero baselines. Save data and inspect the report preview before appending it to the editable draft. Gemini can select metric observations and bounded recommendations without supplying factual figures or causal claims.

## 1.5.0 document management

Run `npm run db:init` before upgrade. Sort the library by update time or title and use Archived to view archived records. Owners can restore archived documents or delete them after confirmation. Archive preserves the saved approval state, PDF, and history. Duplication and templates reuse saved text and document type in a new draft. History shows up to 50 saved prior revisions. The verified PDF language is English. The PDF embeds the bundled Latin font and supports branded logos, multi-page text and the configured high-contrast brand color.

## 1.6.0 commercial controls

Run `npm run db:init` on upgrade. Billing displays successful usage and quota dates. `GEMINI_GLOBAL_DAILY_LIMIT` defaults to 200 total attempted provider calls per UTC day across the installation. An invalid or failed provider reply can count against that operational cap while leaving the workspace’s successful-draft allowance available. Save individual Gemini preferences in Settings. Owners can list and revoke pending invitations and change Editor and Viewer roles. Pending checkout recovery requires a provider-confirmed canceled transaction.

## 1.7.0 staging package

The Hostinger staging ZIP has `package.json` at its root. Configure Node.js 24 and an HTTPS origin. Use the assigned port and the managed startup settings in [DEPLOYMENT.md](DEPLOYMENT.md). This package has been verified locally and still needs staging account checks.

## 2.0.0 release candidate

This package contains the completed local implementation and verification evidence. Public launch is gated on the following checks and founder approval. Use [DEPLOYMENT.md](DEPLOYMENT.md) to stage it.

### Private beta checklist

- [ ] Verify the actual Hostinger domain, DB engine and version, startup entry, assigned port, migration grants, HTTPS and cookie handling.
- [ ] Confirm SMTP verification and recovery delivery and publish a working support contact.
- [ ] Test with representative synthetic workspace data, exports, archives and account deletion. Restore the hosted backup to a separate database.
- [ ] Run the remaining browser and manual accessibility checks across the target browsers, devices, both themes and keyboard navigation.
- [ ] Confirm operational monitoring, alert delivery, resource usage, and rollback behavior on the hosted plan.

### Production launch checklist

- [ ] Confirm approved product name, public policy and refund copy, privacy disclosures and customer support ownership.
- [ ] Verify the actual Google project model, regional/data terms, quotas and budgets before any customer content is sent.
- [ ] Verify Paddle seller and payout eligibility, approved price IDs and terms, then run actual sandbox checkout, webhook, recovery and cancellation checks.
- [ ] Complete an independent security review and close findings that affect public access or customer data.
- [ ] Obtain founder approval to publish, charge customers and process real customer data. Activate credentials through the approved secret store and record deployment verification.
