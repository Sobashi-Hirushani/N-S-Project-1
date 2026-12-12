# Changelog

## Dashboard accessibility and draft recovery

Increased sample dashboard tap targets and policy text contrast. Added recovery for unfinished template forms across tabs and restored offline editing for saved drafts.

## Planned upload limits

Pricing shows the current 2 MB cap and the planned 5, 25, and 100 MB tier limits.

## Plan comparison colors

Added separate plan tints and a text label for features shared by all plans.

## Custom plan readability

Increased text size, line spacing, and padding in the custom-plan callout.

## Billing and plan comparison

Grouped trial, usage, plans, and refunds on the billing screen and added an expandable comparison for phones.

## Workspace header

Renamed the workspace’s Product link to Home and kept search and account actions on one row.

## Business Memory guidance

Added a guided first company profile, suggested uses on profile cards, a review step for selected drafting guidance, and a saved timestamp for workspace notes.

## Template library

Added four starter templates, starter and saved previews, client-name fields, and a review step for saving document text as a template.

## Workspace theme switch

Moved the signed-in theme switch to the left sidebar and the mobile navigation drawer.

## Account email queue

- Queue account and support mail in MariaDB with encrypted payloads, bounded retries and shared rolling send limits. A configured verified owner can see the deployment quota in Settings.

## Report upload limits

- Stream report files to private temporary storage and limit parser concurrency. Tiered upload limits are available for staging behind a disabled flag. The active cap remains 2 MB.

## Draft synchronization

- Open document editors follow saved revisions. Concurrent edits remain in the editor until the user compares them with the newer saved version and makes a choice. Other users receive updates through the authorized document API.

## Business drafting allowances

- Business accounts have separate monthly allowances for 500 AI operations drafts and 300 AI reports across their Business workspaces. Billing and drafting show usage and the UTC reset date. Existing workspace history stays in place.

## Release candidate · Mobile keyboard focus

- Keep keyboard-focused workspace controls visible above the bottom navigation on short screens.

## Release candidate · Offline startup

- An offline reload can reopen the current draft in the same browser tab. Reconnecting returns the recovered text to the workspace editor for review.

## Release candidate · Client logos

- Workspace owners can add, replace, and remove PNG logos in Client Profiles. Approved reports use the linked client logo when PDF branding is available.

## Release candidate · Document history

- Browser Back returns to the filtered library. Browser Forward restores the open editor and its unsaved text during the same session.

## Release candidate · Document library

- Added a Client filter to All Documents. Search, type, status, sort and client selections work together. Document actions reload the current results page and return to the last available page if needed.

## Release candidate · Document recovery

- Reconnect saves unsaved editor text from before or during a connection drop and keeps the document’s review status. If a newer saved revision exists, reopening offers a choice between the recovered text and the saved version.

## Release candidate · Trial and hosting

- Payments are off by default. Trials can start and expire without payment credentials.
- Added a skippable welcome flow that saves selected answers in Business Memory.
- Added a Dockerfile, health endpoint, configurable URL prefix, and share metadata.
- Added HTML fallbacks for the contact and custom plan forms.

## Release candidate · Public website and workspace search

- Brought the blue-violet preview, product tour, pricing, and FAQ into the server-backed application.
- Added public Help and Contact pages, a pricing comparison, a custom plan form, and shared refund wording.
- Added keyboard-accessible workspace search for documents, saved templates, and help.
- Moved public plan prices and trial defaults into shared configuration. The configured trial is seven days.

## 1.0.0

- Added public product, pricing and policies pages.
- Added team invitations, memory profiles, account export, password recovery and deletion.
- Added local and Gemini drafting, XLSX and text-PDF report imports, and configurable PDF branding.

## 0.3.0

- Added Paddle Checkout, signed subscription webhooks, an owner-accessible billing portal and a 14-day no-card trial with post-trial read-only access.
- Added exact decimal aggregation for metric/value CSV input and PDF downloads for approved documents.
- Added real MySQL tests for billing with simulated Paddle responses, and browser coverage for report calculations and PDF download.

## 0.2.0

- Added an Express and MySQL workspace flow with accounts, sessions, membership-scoped records, editable Business Memory and manual document review.
- Added real database browser and API integration tests and a paid-launch requirements checklist.

## 0.1.1

- Applied explicitly saved appearance during document startup and confirmed successful local saves.
- Fixed modal dismissal and focus after navigation and resize, and sent header search directly to the input.
- Centralized brand inputs and moved shared document UI into one module.
- Expanded automated viewport, touch target, contrast and accessibility coverage. Included the independent baseline audit and command output.

## 0.1.0

- Established the React, TypeScript, Vite and Tailwind frontend with replaceable branding.
- Recreated the responsive Stitch workspace hierarchy with accessible navigation, document previews and appearance settings.
- Added local synthetic documents, search and filtering, reusable controls, and loading, empty and error feedback.
- Added browser tests, design inventory and local and Hostinger staging instructions.

## 1.0.1

- Added safe metric classification and exact typed aggregation, heavy-operation rate and concurrency limits, a configurable Business AI cap and expiring quota reservations.
- Added email ownership checks for new checkout and Gemini, plus paginated workspace document search and filtering.
- Added MySQL migrations and regression coverage for email codes, quota recovery, pagination and workspace isolation.

## 1.1.0

- Unified the signed-in and demo workspace shell with desktop navigation, mobile drawer and quick navigation.
- Added real dashboard counts and recent documents, accessible document-type selection, and document deletion confirmation.
- Grouped settings, team, billing and help into routes and aligned public product, pricing and policy pages with the supplied references.

## 1.2.0

- Added editable Company, Department, Client and General Business Memory profiles with workspace access controls and revision checks.
- Drafting accepts explicit profile selections and returns the context and structured fields applied. Account export includes profile fields.

## 1.3.0

- Added persisted, revision-protected document guides for SOPs, work instructions, training guides, QA checklists and department policies.
- Added structured compilation, progress recovery, optional Business Memory, and review before applying generated content.

## 1.4.0

- Added client report inputs, saved reporting periods, file mapping, exact KPI comparisons and a compiled review preview.
- Added constrained Gemini observations and recommendations tied to saved KPI indices.

## 1.5.0

- Added document revision history, archive and restore, duplication, sorting and reusable saved templates.
- Extended account data export and verified multipage branded PDF output in English.

## 1.6.0

- Added workspace usage, a service-wide daily Gemini attempt cap, personal Gemini opt-out, team role changes, and invitation listing and revocation.
- Added checkout recovery when Paddle confirms the exact pending transaction is canceled.

## 1.7.0

- Added Node.js 24 startup settings, a health endpoint, explicit startup migration support, and local MySQL/MariaDB data decoding compatibility.
- Added the Hostinger staging guide and configuration example.

## 1.8.0

- Recorded the clean install, database suites, Chromium verification, security review, load run and restore checks.
- Added documented Playwright engine selection and recorded Firefox and WebKit environment blockers.

## 2.0.0 release candidate

- Packaged the reviewed source, migrations, configuration examples, local verification and launch checklists.

### Browser verification follow-up

Chrome for Testing, Microsoft Edge and Linux WebKit each passed the full 32-case suite with the MariaDB fixture. Firefox completed 31 cases across the initial run and targeted reruns. The remaining axe scan reproduced a Firefox page crash. This evidence refresh leaves application code and the original release archive intact.
