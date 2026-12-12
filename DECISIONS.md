# Decisions

## Dashboard accessibility and draft recovery

Keep a shared recovery copy per account, workspace, and template in the same browser. Prefer each tab’s own recovery copy so edits made in two open tabs can survive reload independently. Saved documents continue to use server revision checks.

## Planned upload limits

Use shared tier defaults for pricing and server configuration. Label the larger values as planned until measured staging results support activation.

## Plan comparison colors

Use teal, violet, and blue for Starter, Professional, and Business respectively. Use neutral shading and an explicit label for features with the same value across plans.

## Custom plan readability

Use a dedicated layout for the custom-plan callout so its spacing can match the short heading, description, and action.

## Billing and plan comparison

Keep the side-by-side table on larger screens. Use expandable plans on phones and source both layouts from the same comparison data.

## Workspace header

Keep the workspace menu, search, Home, and Sign out on one row. On compact screens the search results use the width of the header.

## Business Memory guidance

Keep client profiles on their own page and make guidance selection explicit for each draft. Use the same server formatter for the preview and generation. Report guidance can prioritize AI suggestions without changing the calculated figures.

## Template reuse

Keep saved templates as independent copies of document text. An optional client profile fills [Client name] fields during creation. Reports still use the report form for their periods and metrics.

## Workspace theme switch

Place the light and dark switch after the navigation links in the sidebar and its mobile drawer so it is available across workspace pages.

## Mobile keyboard focus

- Use the bottom navigation’s measured position to scroll keyboard-focused controls into view when the dock overlaps them.

## Offline startup

- Cache only the static recovery screen. Keep draft text in session storage and verify the signed-in workspace, document status and revision before resuming online.

## Client logos

- Store a sanitized PNG against the client profile. For plans with PDF branding, use the linked client logo on the report cover and fall back to the workspace logo. Previously downloaded PDFs retain the image they were exported with.

## Document navigation

- Give the open editor a separate history entry from All Documents. Keep that editor mounted when stepping back to the library so Forward can restore it in the same session.

## Document library

- Match reports to saved client profile IDs within the active workspace. A typed name alone does not establish that link.

## Document recovery

- Keep recovery copies in the editing tab. A reconnect uses the revision the user edited. Require an explicit choice before recovered text can replace a newer saved revision.

## Launch checkpoint decisions

- Keep existing payment integration dormant behind `PAYMENTS_ENABLED`. The seven-day trial works without payment keys.
- Use current workspace documents to measure trial slots. Archives count, and permanent deletion frees a slot.
- Keep the Express production service and MariaDB. Support root deployment and an optional path prefix. The Dockerfile runs the same Node entry point.

## Public release candidate decisions

- Use the existing public preview visual language in the release candidate. Preserve the server-backed workspace and the distinction between fictional sample data and signed-in data.
- Display the currently enforced upload and shared Business limits until larger imports and separate fair-use caps are implemented and tested.
- Route support and custom plan requests through the existing SMTP configuration. Use the displayed support address as an email fallback.
- Keep local verification separate from live Paddle, SMTP, and AI account readiness.

## 0.1.0

- Use the fully responsive W02 export as the structural reference. Use the full token specification’s Syntropic Enterprise light and Obsidian Violet dark palettes. Keep the same content and controls across themes and breakpoints.
- Preserve the dark mobile reference’s quick navigation alongside a modal drawer containing the desktop navigation groups. Omit simulated telemetry, urgency and elapsed-time claims from the sample dashboard.
- An open-source icon mark substitutes for the logo screenshot. The provisional product name and fictitious workspace identity live in one configuration module. The font is bundled locally with the app.
- Use simple hash navigation so static shared hosting can serve bookmarked screens without server-side rewrites. Preview and search operate on a local fixture list. Future links expose explicit availability rather than invoking mock operations.
- Use native modal and form elements with CSS semantic tokens. Store only the validated appearance selection on the browser origin. System theme follows the media query continuously. No remote runtime calls or tracking are included.
- Use the Hostinger details supplied in the approved brief. A separate plan sheet, hPanel access and hosting compatibility results were unavailable. The milestone deploys as static assets and leaves backend selection open.

## 0.1.1

- Preserve the existing Stitch layout and palette. Move the branded color inputs to one config and select semantic colors through the browser color scheme. Apply an explicit theme in the generated HTML before React loads.
- Dismiss transient overlays on navigation. Use the content landmark when a drawer opener disappears and focus the search input when header search opens Documents.
- Separate the document browser and list from the dashboard without adding a service layer. Keep demo fixtures local and readonly.

## 1.0.0

- Use the same-origin UI and API for product pages, accounts, billing and workspace data.
- Keep templates usable without external providers. Opt in to Gemini per draft and require operator-managed SMTP and billing credentials for those integrations.
- Parse supported report tables with deterministic arithmetic. Cap format complexity to fit modest hosting and preserve document review before PDF export.

## 1.0.1 safety corrections

- Business shares one 200-draft default cap across reports and operations. The cap is read on startup and shown before checkout. The existing Starter, Professional and Business prices stay at US$19, US$49 and US$99.
- Gemini calls and new checkout require verified email. Sign-in, document access, templates, billing recovery and privacy controls remain available during migration.
- Use 10 AI requests and 12 requests each for imports and PDF export per IP per minute per API process. Accept up to two AI generations, one file import and one PDF export simultaneously per process. Saturation returns a retryable response. Database reservations protect the workspace quota across processes.
- Report imports use six-place fixed-point arithmetic. Untyped repeated counts are accepted for existing click, impression, order and conversion exports. Typed imports make the additive assumption and units explicit.
- Document title search treats SQL wildcard characters literally. Limit pages to 25 results and validate filters on the server.

## 1.1.0 workspace foundation

- Use hash routes within the existing Vite entry point. Old `?workspace=1` links open Overview and deep links retain their route through sign-in.
- Render dashboard counts and recent records from tenant-scoped MySQL data. Workspace status stays visible across navigation.
- Group existing account, workspace, team, branding and billing tools under navigable routes. Published contact email is set at build time with `VITE_SUPPORT_EMAIL`.
- Keep the supplied UI variants in the coverage matrix and use the existing semantic theme tokens. Use native radios for document type selection and a native dialog for deletion.

## 1.2.0 Business Memory

- Keep the existing profile IDs and notes. Existing entries become General profiles. Share the type-specific field definitions between the API and UI.
- Make workspace guidance and profile selection opt-in per draft. Allow up to three profiles and cap combined context at 10,500 characters to fit the current editor.
- Keep profile writes owner-only and use an optimistic revision to prevent overwrites. Account exports retain structured fields.

## 1.3.0 guided operations drafting

- Use a reusable five-step guide with type-specific prompts and output headings. Keep business data in the existing workspace database.
- Store progress against the document with a separate revision so guide updates and document edits can proceed independently.
- Keep manual editing available for existing records, and validate Gemini section count and heading order for guided drafts. Local templates retain supplied facts for human review.

## 1.4.0 client reporting

- Store up to 30 metrics as decimal strings and specify one unit per metric across both periods. Report relative changes to two decimal places and use percentage points for the difference between percentage values.
- Map one explicit Google summary row per period to avoid interpreting or aggregating dimension rows with overlapping data.
- Gemini receives metric labels and computed comparison results. It chooses validated metric indices and recommendation IDs. The server renders all figures and directional text.

## 1.5.0 document management

- Preserve draft and approved states when archiving. Record prior saved content and status in the same transaction as a new revision.
- Copy the document type and saved text for duplication and templates, so each new draft requires its own review.
- Use a recoverable archive alongside owner-only permanent deletion. Keep earlier revisions and template content in the owned workspace data export.

## 1.6.0 commercial controls

- Count successful drafts for each workspace and count provider attempts against a separate configurable daily deployment cap. Preserve existing plan prices.
- Give individual users a server-enforced Gemini opt-out while keeping local templates available.
- Keep invitation secrets one-use, expiring and hashed. Give owners separate revocation identifiers and permit changes only between Editor and Viewer.
- Clear a known checkout only when Paddle confirms cancellation and the transaction reference matches. Keep ambiguous transactions available for operator reconciliation.
