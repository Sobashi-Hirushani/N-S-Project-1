# QA report · 0.1.1

## Dashboard accessibility and draft recovery

Chromium passed 22 dashboard and public-page checks and a separate workspace integration test covering concurrent edits across tabs and accounts, revision history, offline reconnect, and rapid saves. A focused 360 px light-mode Axe check passed for policy card contrast. A two-tab check verified that a new tab recovers an unfinished template form and that each open tab keeps its own edits after reload. The production build, type check, and lint for the edited files passed.

## Planned upload limits

Chromium checked both upload rows at desktop and phone widths in light and dark mode. Build, lint, and the upload policy test passed.

## Plan comparison colors

Chromium verified distinct plan tints, shared rows, and mobile plan details in both themes. Scoped Axe checks, build, and lint passed.

## Custom plan readability

Chromium verified callout spacing, text sizes, and the request dialog at 320, 880, and 1440 px in light and dark mode. Build and lint passed.

## Billing and plan comparison

Chromium verified signed-in Billing, the direct comparison link, expandable mobile plan details, and the desktop table at 320 px and 1440 px in both themes. Build and lint passed.

## Workspace header

Chromium verified the shared signed-in header in both themes, including mobile search and Home navigation. The header stayed on one row on five routes at widths from 320 to 2560 px.

## Business Memory guidance

The Chromium workspace workflow passed against migrated MariaDB, including guided profile setup, notes persistence, and reviewing the exact guidance before compiling an SOP. Report unit tests verified the AI request with a mock provider.

## Template library

Workspace browser coverage checks starter and saved previews, editing the template copy before saving, and choosing a client profile to fill the client name in a new editable draft. The combined workflow passed against local MariaDB. Chromium also opened template previews at 320 px in both themes with no horizontal overflow.

## Workspace theme switch

Chromium passed signed-in Settings at 1440 px and 360 px, including the sidebar and drawer switches, the absence of a header switch, and persistence after reload. Build, type checking, and lint passed.

## Local staging and keyboard focus

Validated MariaDB migration, prefixed health and share metadata, production session cookies through a local HTTPS proxy, trial access with payments disabled, and the three account mail flows with local capture. Native Chromium 200% zoom passed on Product, Pricing, sample Documents and Sign in in both themes. The new focus-scroll behavior passed all 38 WebKit tests against MariaDB and four focused Chromium keyboard and navigation tests.

## Offline startup

The Chromium workflow reloads the editor with networking disabled, changes text on the recovery screen, and reconnects to review it in the signed-in editor. It also checks that a fresh tab cannot see the same recovery text.

## Client logos

The workspace test covers invalid PNG rejection, upload and display, PDF use, removal, and workspace logo fallback. The server test covers trial access and PDF branding limits.

## Document history

The workspace test exercises Back and Forward from a client-filtered report, checks keyboard focus in the library, and verifies unsaved editor text after Forward.

## Document library

The workspace browser test covers assigning a saved client to a report, filtering the library, reopening the matching report, and clearing the filter.

## Document recovery

The workspace browser test covers text entered before a connection drop, reconnect from Needs review, a conflicting server revision, and undo after confirmed removal to Archived.

## Launch checkpoint

Chromium ran 38 browser tests and produced 108 screenshots for nine public or sample and nine authenticated views at 360, 768 and 1440 px in both themes. The screenshot checks found no horizontal page overflow. A separate launch with `SITE_URL=http://localhost:3012` and `BASE_PATH=/launch-test` verified public links, sign-up routing, authenticated navigation, deep 404 and sitemap.

The 16 server tests include day-eight trial behavior, concurrent trial document creation, and simulated mail and billing. Contact and custom plan forms submit without JavaScript and show an email-service-unavailable message on a host without SMTP. Browser checks covered Chromium only in this pass. Docker image build, real hosting and provider delivery, screen reader, Lighthouse and in-app browsers remain unverified.

## Current release candidate

- Build, standalone type check and lint passed.
- Chromium with MariaDB passed all 38 browser tests. The public pages were scanned with axe at 360, 768 and 1440 px in both themes. Browser checks covered keyboard search and the existing signed-in document and reporting flows.
- All 14 server tests passed, including simulated Paddle responses, file parsing, PDF generation, support form validation and workspace access checks.
- The Express service returned the sitemap and a 404 status for an unknown public page.
- A real screen-reader pass, Lighthouse measurements, provider-account checks and actual SMTP delivery remain unverified.

## Executed commands

Both versions ran in clean release-source directories with Node v24.22.3, npm 11.19.1 and Chromium 156.0.8078.79. Every command below returned exit code 0 on the baseline and final revision. The original console streams, including versions, asset sizes, notices and every test result, are in [baseline.log](verification/baseline.log) and [revision.log](verification/revision.log). The commands ran in order using a shell pipeline with pipefail.

| Command | v0.1.0 baseline output | v0.1.1 revision output |
| --- | --- | --- |
| `npm ci` | `added 175 packages in 4s` | `added 175 packages in 4s` |
| `npm run build` | `✓ built in 245ms` | `✓ built in 239ms` |
| `npx tsc --noEmit` | No output | No output |
| `npm run lint` | `eslint .`, no diagnostics | `eslint .`, no diagnostics |
| `CHROMIUM_PATH=/usr/bin/chromium npx playwright test` | `20 passed (23.1s)` | `26 passed (37.9s)` |

Vite emitted the same two Lucide client-directive notices in both builds. The runner reported a NO_COLOR/FORCE_COLOR warning. The source stylesheet changed from 12,553 to 12,272 bytes. Built CSS went from 7.00 to 7.03 kB gzip. This is a maintainability change.

## Regression results

- The 16 dashboard cases checked all eight original viewports in both schemes, navigation, horizontal fit and 44 × 44 CSS pixel targets. Axe returned no violations at 320px, 768px, 1440px and 2560px in both schemes.
- The narrow browser and appearance routes were checked for fit, target sizes and axe violations in both schemes. The mobile drawer was scanned, and keyboard checks verified visible focus, Escape, focus return and a document action above the mobile dock.
- The saved scheme was verified while the app chunk was held in both override directions. System responds to preference changes and explicit preference persists across reload.
- Browser Back closes document previews and focuses the destination. The drawer hands focus to content when its opener disappears at the desktop breakpoint. Header search sends focus to the document search field. Existing filter, empty, preview and error recovery tests remained green.
- Full-page Chromium dashboard screenshots were pixel-identical to v0.1.0 at 320px, 768px, 1440px and 2560px in both schemes. The comparison was against the released web app. The Stitch deviations are recorded in [AUDIT_REPORT.md](AUDIT_REPORT.md).

The automated evidence does not establish WCAG 2.2 AA conformance.

## UX and ethical design coverage

- Use familiar grouped navigation and explicit destinations for Jakob’s Law, recognition over recall and Nielsen’s consistency heuristic.
- Expose a small set of main actions, group related labels, and order sections by task priority. This applies Hick’s and Miller’s laws, serial position, proximity, similarity, continuity and common region without hiding secondary routes.
- Use generous targets, a distinct browse action, text-labeled statuses, and clear separation between content and background. This supports Fitts’s Law, figure-ground, Prägnanz and the Von Restorff effect.
- Keep recent and pending documents visible, preserve the same structure in both themes and show prompt search feedback. Pending status supports task resumption. The active route and result count provide visibility of system status.
- Read-only previews prevent unintended changes, and Escape gives users a predictable exit. Plain-language errors and recovery help users diagnose issues and retain control. Consistent spacing, plain layouts and documented behavior keep the interface learnable.
- Apply progress-related principles when a future feature has a real multi-step workflow. The dashboard deliberately omits simulated urgency, financial claims, usage quotas and testimonials.

## Manual checks remaining

1. In Chrome, Safari, Firefox and Edge, resize through all eight widths. Check 320px at short landscape heights, mobile safe areas, touch targets, foldable layouts, text zoom and 400% browser zoom. Check all implemented pages for clipping and reading order.
2. With keyboard only, follow the skip link, traverse all sidebar or mobile controls and switch themes. Verify the visible outline, absence of obscured focus near the mobile dock, logical tab order and restoration after each dialog.
3. Test with VoiceOver/Safari and NVDA/Firefox or Chrome. Confirm names, roles, statuses, preview dialog announcement and route changes. Try forced colors, high contrast and reduced motion.
4. Deploy the static build to an authorized Hostinger staging root. Verify HTTPS, asset responses, hash routes, refresh, direct links and browser storage from the staging origin.

## Limits

Full device, assistive technology, browser-engine and staging verification remains open. Hosting assumptions come from the project brief. The package contains a local demo with no real accounts, document writes, API calls, uploads or AI. Browser storage holds only the appearance setting. Review provider terms, tenancy and secrets handling before introducing those later features.

## 0.2.0 staging verification

Build, type-check and lint completed successfully. The integration suite ran against MySQL 8.4.13 and Chromium with `WORKSPACE_INTEGRATION=1 CHROMIUM_PATH=/usr/bin/chromium npx playwright test --workers=1`. All 28 tests passed in 40.6 seconds. See [the run log](verification/staging-browser.log).

The first MySQL run exposed a stored password hash that exceeded its column width. The schema was corrected and rerun. The passing suite includes account creation, logout and login, persistence, document approval, two independent workspaces, stale revision rejection and state-changing origin checks. The baseline dashboard checks remain in the suite. Hosting, live payments, AI, accessibility on assistive technology and production recovery flows were outside this test.

## 0.3.0 billing, reports and PDF

- Build, TypeScript checks and ESLint ran successfully.
- The Node billing suite ran against MySQL 8.4 with two passing tests. It used simulated Paddle HTTP responses and exercised signed events, modified or expired signatures, checkout reuse, event ordering, an inactive subscription and owner portal routing.
- The integrated Chromium suite passed all 29 tests in 36.7 seconds. It includes the existing dashboard checks, a checkout-link validation check, and MySQL-backed workspace tests. The browser workflow approves and downloads a PDF and uploads a CSV whose decimal values sum to 0.3.
- The raw log is in [verification/paddle-and-workspace.log](verification/paddle-and-workspace.log). No live or Paddle-sandbox account transactions were made. PDF output uses the workspace name and a Latin font. Custom branding, multilingual rendering verification, and tagged PDF accessibility are outside this release.

## 1.0.0 release verification

The test matrix runs on Node.js 24, Chromium and MySQL 8.4. It covers checkout signature and state handling, account recovery and session revocation, tenant isolation and document deletion, email-bound team invitations, Business Memory profiles, PDF branding, exact-decimal report imports, public pages, and keyboard and layout tests of the base dashboard. PDF and XLSX fixtures are generated programmatically. No external provider received test data.

Run `npm run build`, `npm run typecheck` and `npm run lint`. Run the Node suite with `node --test server/*.test.mjs` and supply `BILLING_TEST_DATABASE_URL` to run the MySQL billing test. Run `WORKSPACE_INTEGRATION=1 npx playwright test --workers=1` with the local API available. The exact release output is included in `verification/final-release.log`. The npm production dependency audit reported zero known vulnerabilities at the time of verification.

Paddle, Gemini and SMTP behavior used simulated provider traffic. Live deployment, email deliverability, actual checkout, scanned PDFs, and manual assistive-technology compliance are outside the reported test results.

Final run result: build, strict type-check and lint exited 0. The Node suite passed all five tests and Playwright passed all 31 tests in 38.2 seconds.

## 1.0.1 safety corrections

The approved input archive was preserved with SHA-256 `047897f51ca894644ccb39ec48bdfe2107396cf6ad0eb8a7fb06cb096af61539`. The baseline used Node 24.22.3 and npm 11.19.1. The initial install failed on the default npm cache, and an unchanged lockfile installed successfully with a writable workspace cache. Baseline build, type check, lint and server tests passed. The stock browser run lacked the Playwright browser binary. System Chromium passed 28 baseline frontend tests with three MySQL workspace scenarios skipped. See the `verification/v1.0.0-*` logs.

MySQL 8.4 locally verified the migration and API regressions. SMTP delivery and actual Gemini and Paddle traffic remain unverified. Integration tests use synthetic accounts and simulated provider responses. The local MySQL connection uses the existing pinned server-key workflow.

The final checks passed on Node 24.22.3 and npm 11.19.1.

| Check | Result |
| --- | --- |
| Production build, TypeScript and ESLint | Exit 0 |
| Node server tests with MySQL 8.4 and simulated providers | 8 passed, exit 0 |
| Chromium Playwright with the workspace API and MySQL enabled | 31 passed, exit 0 |
| Fresh migration, repeat migration and v1.0.0 data upgrade | Exit 0. Existing session, sign-in and document confirmed after migration |
| npm dependency audit | Exit 0, zero advisories reported |

See `verification/v1.0.1-final-*`, `verification/v1.0.1-migration-*` and `verification/v1.0.1-legacy-upgrade.log`. The final browser run followed a test-selector correction for two document type controls. Staging deployment and commercial launch gates remain open.

## 1.1.0 workspace foundation

Node 24.22.3 and npm 11.19.1 passed the production build, TypeScript, ESLint and eight server tests with local MySQL. Chromium 156 passed all 32 Playwright tests against the workspace API. The suite includes both theme overrides, eight dashboard widths, and signed-in Settings scans in both themes at 320, 768, 1440 and 2560 pixels. It verifies mobile drawer dismissal, keyboard destination focus, preference persistence, creation, filtering, review and PDF export.

The initial run exposed a stale test assumption about where Business Memory was rendered after sign-in. The first rerun reached the existing auth limit because tests shared a local process. The final suite used a fresh process with the same limits. See `verification/v1.1.0-browser-fresh.log` and companion build, lint and server logs. Other browser engines, actual provider traffic and manual screen-reader evaluation remain unverified.

## 1.2.0 Business Memory

The build, TypeScript, ESLint, eight server tests and all 32 Chromium tests passed with MySQL. The migration passed on an existing test database and on repeat. Browser integration covered profile creation, opting into a profile, and applied-context display. API tests covered legacy profile creation, multi-profile selection, invalid field rejection, stale revisions, owner-only updates, cross-workspace selection rejection and generation leaving profile revisions unchanged. See `verification/v1.2.0-*`. Provider traffic was simulated.

## 1.3.0 guided operations drafting

Local build, TypeScript, ESLint, nine Node tests, 32 Chromium tests and fresh/repeat MySQL migration commands exited 0. The Chromium workflow verifies save, reopen, Back, compilation with Business Memory, editing, approval and PDF download. API coverage checks cross-workspace reads, viewer write denial, stale guide revisions and incomplete compilation. Gemini schema tests use simulated responses. See `verification/v1.3.0-*`.

## 1.4.0 client reporting

Build, TypeScript, ESLint, 12 Node tests, 32 Chromium tests and fresh/repeat local MySQL migrations exited 0. Tests cover CSV import, phase saving, relative change, preview and editing, exact arithmetic, missing values, zero baselines, invalid dates, duplicate unit variants, Google mapping and constrained simulated AI output. See `verification/v1.4.0-*`.

## 1.5.0 document management

Chromium passed all 32 tests after distinct component keys corrected a duplicate guide on reopen. Build, TypeScript, corrected ESLint run, 13 Node tests, and fresh/repeat local MySQL migrations passed. Document workflows exercised version viewing, template saving and selection, archival read-only behavior, restoration and duplication. PDF regression verified that English text and titles extract across pages, the last paragraph remains present, and a logo image is embedded. The report input validator also received a lint correction with unchanged control-character rejection and three passing report unit checks. See `verification/v1.5.0-*`.

## 1.6.0 commercial controls

The build, TypeScript, ESLint, 13 Node tests, 32 Chromium tests and fresh/repeat MySQL migrations passed. Tests cover daily provider capacity, successful workspace allocations, privacy opt-out, pending checkout reconciliation, invitation revocation and role changes. Checkout and Gemini used simulated providers. See `verification/v1.6.0-*`.

## 1.7.0 staging verification

The app built under Node 24.22.3 and npm 11.19.1. TypeScript, ESLint, 13 Node tests and 32 Chromium tests passed with local MariaDB 11.8.10. Fresh and repeat MariaDB migrations exited 0. A locally trusted HTTPS reverse proxy verified production startup migration, built frontend, health response, HSTS and Secure, HttpOnly, SameSite=Lax session options. This was a local comparison environment. See `verification/v1.7.0-*` and [DEPLOYMENT.md](DEPLOYMENT.md) for external verification.

## Release candidate verification

| Verification | Result |
| --- | --- |
| Clean lockfile install, production build, TypeScript, ESLint | Exited 0 on Node 24.22.3 and npm 11.19.1 |
| Node and API suites on MySQL 8.4 and MariaDB 11.8.10 | 13 passed per engine, including simulated Paddle, Gemini and mail transport |
| Chromium 156 with the workspace API and MariaDB | 32 passed, including responsive layout, both themes, keyboard focus and axe checks |
| Dependency advisory scan | Exited 0 with zero reported vulnerabilities at check time |
| Local HTTPS staging proxy | Health, static app, HSTS and secure session flags verified |
| Synthetic read load | 200 successful requests with 8 concurrent clients, p95 17.1 ms, observed RSS sample 98,624 kB after the run |
| MariaDB backup and restore | SQL restore to a separate database, application sign-in and document read verified |
| Development email capture | Private file permissions and working verification code verified |
| Firefox 159.0 | 29 passed on the full run. Two of three browser crashes passed on a one-worker rerun. The theme test still crashed during the axe scan in both the rerun and an isolated reproduction. |
| WebKit 27.2 | 32 passed on Linux with local MariaDB and temporary shared libraries. |
| Chrome for Testing 158.0.8127.88 | 32 passed on Linux with local MariaDB. |
| Microsoft Edge 158.0.4370.45 | 32 passed on Linux with local MariaDB. |
| Apple Safari, actual devices and manual screen-reader operation | Planned external verification |

Commands and observed output are in `verification/final-*` and the milestone logs. The responsive sweep exercised 320, 375, 390, 768, 1024, 1440, 1920 and 2560 pixels. Automated axe results are limited to the pages, widths and states the suite traversed. The pricing, billing and settings source was reviewed for fabricated claims, artificial urgency, preselected paid plans, hidden fees and cancellation or deletion obstructions. Account-specific checkout terms and real flows remain external checks. No WCAG compliance, hosted performance or security certification is claimed.

### Browser verification follow-up

The WebKit run used a local library directory and exercised the same suite as Chromium. Firefox launched successfully with writable profile directories and its own sandbox enabled. The workspace wrapper made `/proc/self/uid_map` read-only, so the successful launch and suite used an approved runner outside that wrapper. The remaining theme scan lost the page process during axe analysis. The isolated rerun reproduced the crash on built assets after the theme and reload assertions had passed. Logs are in `verification/continuation-*`.
