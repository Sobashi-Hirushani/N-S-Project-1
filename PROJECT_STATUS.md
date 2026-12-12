# Project status

## Dashboard accessibility and draft recovery

Unfinished template forms recover in the same browser. Save draft creates the workspace document for other devices and team members.

## Planned upload limits

The hosting build includes planned upload tiers in the pricing UI. The upload cap remains 2 MB on the initial deployment.

## Plan comparison colors

The pricing comparison uses the same plan colors on desktop and mobile.

## Custom plan readability

The custom-plan callout has readable body and button text on desktop and phones.

## Billing and plan comparison

Billing and Pricing use plain descriptions of trial access, usage, and plan inclusions.

## Workspace header

The signed-in workspace uses a shared single-row header across its pages.

## Business Memory guidance

Business Memory includes first-profile setup and guidance review in both drafting flows. Existing workspaces need the additive database migration before starting the updated server.

## Templates

The signed-in workspace offers six starter templates and workspace-only saved templates. Editors can start a named draft or review and save document text for reuse.

## Workspace appearance

The signed-in light and dark switch is available under Theme in the workspace navigation.

## Current staging package

- Business allowances are 500 AI operations drafts and 300 AI reports per account per UTC month.
- Saved document revisions sync across open tabs. Concurrent local text is preserved for explicit review.
- Uploads stream to temporary files. The 2 MB cap is active. Larger caps require private staging verification.
- A database-backed mail queue is ready for staging SMTP configuration. Checkout remains disabled.
- Follow [the private staging guide](HOSTINGER-STAGING.md) and [manual staging QA](STAGING-MANUAL-QA.md) before launch.

## Launch checkpoint

The server-backed app runs locally at the root and under a configured URL prefix. Trial expiry and document access are verified against MariaDB. Public launch, live email and Google sign-in still require configured hosting and provider accounts. Paddle is off by default.

Unsaved text in an open editor can recover after a connection drop. An offline reload can recover the open draft in the same tab after an online visit. Cross-tab synchronization, expanded upload tiers, split Business fair-use caps, and several advanced review and PDF features remain open. The existing upload and Business limits are shown in pricing.

All Documents can filter reports by their saved client profile. The filter stays selected when the report editor closes or the user returns with Browser Back.

Client Profiles supports PNG logos. Approved reports use the linked client logo on plans with PDF branding.

Local staging checks cover the database migration, HTTPS session settings, captured account email and share metadata. The staging host, real inboxes, physical devices and in-app sharing still need verification.

## Current release candidate

The public site and both workspaces are integrated in the React and Express application. Public support and custom plan forms require SMTP. Local browser and database tests use test accounts and simulated Paddle responses.

Release remains gated on real staging email delivery, Paddle sandbox flows, hosting and domain verification, and the remaining product changes. The current upload limit is 2 MB, and Business uses a shared monthly drafting limit. The marketing copy describes the enforced limits.

## Milestone 01 · Frontend foundation

The application includes a responsive dashboard, shared desktop and mobile navigation, an appearance page and a sample document browser. Document search, status filtering and previews work against synthetic fixtures. Dashboard totals derive from those fixtures. Future navigation destinations explain their availability.

Later milestones cover document creation and editing, membership, auth, permissions, workspace persistence, AI generation, billing, private storage and branded exports. This foundation only supports a demonstration workspace. Using it with customer records requires the later authentication, authorization and data-handling work.

The full Stitch inventory and design choices are documented in DESIGN_SYSTEM.md. QA_REPORT.md records the checks run and the manual test plan. Hostinger staging remains unverified.

Recommended next milestone is the SOP authoring form and read-only review flow, using the S01 wizard and S04/S05 review references. Confirm the missing step designs, required inputs and document schema before integrating persistence or Gemini.

## 0.1.1 audit revision

The revision corrects startup appearance, route and drawer focus, and header search. Branding lives in one config and document browsing has a shared feature module. The Stitch layout and default colors are preserved. The audit and raw baseline and revision output are included. Manual screen-reader, other browser engine and Hostinger staging checks remain open.

## 0.2.0 private staging

The account, workspace, Business Memory and manual document review flow now runs against MySQL. Review [LAUNCH_SCOPE.md](LAUNCH_SCOPE.md) for paid launch requirements and [STAGING.md](STAGING.md) for setup.

## 0.3.0 billing and document workflows

ScribeOps can start a Paddle checkout for one of three USD monthly plans, reconcile signed subscription events and open the billing portal. Read-only access applies after the no-card trial or inactive billing when Paddle is configured. The current paid launch is not live. Live and sandbox account onboarding and testing are pending. Report editors can import a small metric,value CSV and append computed totals. Approved records download as workspace-name PDFs. Large and other file formats, AI drafting, custom logos and white-labeling, commercial usage limits, full account lifecycle and public marketing and policy pages remain outstanding.

## 1.0.0

See [RELEASE.md](RELEASE.md) for implemented features, integration configuration and import limits. The release is distributed as downloadable source. The verification logs are included in the package.

## 1.0.1 development roadmap, Milestone 01

| Requirement | Status |
| --- | --- |
| Reproducible approved baseline | Verified |
| Exact decimal totals, classification and incompatible aggregation checks | Tested |
| AI, import and PDF rate and concurrency limits | Tested |
| Finite Business AI allowance and failed-draft recovery | Tested |
| Email verification, sensitive-operation gates and existing account access | Tested |
| Document search, filtering, pagination and indexes | Tested |
| Regression and workspace isolation | Tested |
| Live SMTP and provider account verification | Planned |
| Separate founder approval or later independent audit, if available | Blocked on references |
| Milestone 02 Stitch-by-Stitch coverage and approved page-copy comparison | Verified in 1.1.0 using the supplied references |

## 1.1.0 development roadmap, Milestone 02

The shared workspace shell, authenticated dashboard, document type chooser, library, settings, appearance, team, billing, help and public pages are implemented. See the [design coverage matrix](DESIGN_COVERAGE.md) for the reviewed variants and remaining scope by milestone. Hosted support delivery and final legal copy require installation and business inputs.

The v1.1.0 UI foundation is tested locally. The source checkpoint includes the design coverage matrix and verification logs.

## 1.2.0 development roadmap, Milestone 03

Structured Business Memory profiles, permissions, revision protection, explicit drafting context, account export and backward-compatible migration are implemented and tested locally. Live Gemini verification remains an external gate.

## 1.3.0 development roadmap, Milestone 04

Guided operations drafting is implemented and tested locally. Required inputs, saved steps, scoped access, schema validation, Business Memory, and the existing human review and approval flow are integrated.

## 1.4.0 development roadmap, Milestone 05

Dedicated client reporting is implemented and tested locally. The supported Google input is a single full-period summary CSV. Real provider exports and live provider calls remain external verification work.

## 1.5.0 development roadmap, Milestone 06

Document management and the English branded PDF path are implemented and tested locally. Historical snapshots begin with the first save after migration. Other PDF languages and tagged PDF accessibility remain unverified.

## 1.6.0 development roadmap, Milestone 07

Commercial controls are implemented and locally tested. Account-specific Paddle, Gemini, SMTP, legal and payment approval gates remain open. No provider payment was activated.

## 1.7.0 development roadmap, Milestone 08

The local staging package, Node 24 startup, HTTPS reverse-proxy smoke test and MariaDB 11.8.10 verification are complete. Actual Hostinger domain, hPanel configuration, proxy behavior, provider connectivity and host resource checks require staging access.

## Release candidate status

- Milestone 09 local checks passed for MySQL, MariaDB, Chromium, Chrome for Testing, Edge and WebKit. Firefox passed 31 of 32 cases across the full run and targeted reruns. The remaining Firefox axe crash, Apple Safari, real hosted performance and independent security checks remain open.
- Milestone 10 source, database migrations, configuration, user and administrator documentation, and verification logs are packaged. The launch checklist remains open.
