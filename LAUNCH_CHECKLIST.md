# Launch checklist

For the current release, see [private staging setup](HOSTINGER-STAGING.md), [manual staging QA](STAGING-MANUAL-QA.md), and [measured upload results](UPLOAD-BENCHMARK.md).

## Failed checks in priority order

1. Core flows and delivery · 4, 7, 10, 11, 14, 18, 20–21, 23–28.
2. Document safety and offline recovery · 30, 35, 40.
3. Pages, workspace navigation and missing controls · 2, 8, 13, 15–16, 19, 29, 31, 33.
4. Public claims and policy wording · 3, 5.
5. Branding and preferences · 17.

The starting report did not verify steps 25, 32, 37, 38, 39 or 42 in full. Include them in release sign-off.

## Provider setup

1. Configure MariaDB through `DATABASE_URL`, then run `npm run db:init`.
2. Set `SITE_URL` to the HTTPS site origin. Set `BASE_PATH` if the app runs under a prefix. Run `npm run build` and `npm start`. Check `/health` under that prefix.
3. Set `SMTP_URL` and `MAIL_FROM`. Verify the sender and configure the provider's SPF and DKIM records. Set `SUPPORT_EMAIL` and the matching build-time `VITE_SUPPORT_EMAIL` if using a different support address. Send a contact form and a custom-plan request to the real support inbox. Test verification and recovery from a separate test inbox.
4. To enable AI drafting, set the server-side `GEMINI_API_KEY` and `GEMINI_MODEL`. Test both a successful draft and the basic-template fallback with a failed provider request.
5. Keep `PAYMENTS_ENABLED=false`. Verify that the billing page has trial details and no checkout.
6. Use a staging installation to test Firefox, Safari, Android Chrome and iPhone Safari, screen-reader and keyboard navigation, 200% zoom, and sharing links in a chat app.

## Verified changes in this pass

- Step 2 · The workflow link opened a tour → it now jumps to the three steps → PASS.
- Step 8 · Sample documents only opened a quick preview → added a full read-only view and a Create sign-up prompt → PASS.
- Step 10 · Sign-up lacked a name and consent controls → added both, kept password rules and confirmation, and saved consent → PASS.
- Step 31 · Starter templates were missing → added both requested templates and prefilled the draft → PASS.
- Step 33 · Billing lacked an opt-in → added an unticked, saved preference and planned limits → PASS.
- Step 35 · Trial expiry wording differed → updated the message and verified the read-only state → PASS.

The Chromium suite passed 38 tests. All 16 server tests passed. The full manual 42-step sequence was not completed. Support and custom-plan fallbacks were verified without SMTP. Real delivery remains a launch check.

## Follow-up verification

- Steps 11, 14 and 18 · The installation now sends separate verification, password reset and invitation links when an email transport is configured. The development capture transport verified all three browser flows. Production inbox delivery still needs staging SMTP. Invitation email failures leave a shareable link.
- Step 13 · The trial banner, SOP and report shortcuts, and five phone navigation items were checked at 360 px.
- Steps 15–16 · Business Memory company profiles have five guidance fields. Client profiles have a dedicated page, industry and goals fields. The trial cap passed. Client Profiles supports PNG logos. Run `npm run db:init` before deploying this version to create the client logo table.
- Step 28 · A downloaded report passed PDF text and page-count checks for a cover, page numbers and the input figure.
- Steps 29–30 · Document search shows a count and a clear-filters action. Active owners can confirm an archive and undo it. Permanent deletion requires a separate confirmation. The browser test verified cancel and confirm on an archived copy. Client filtering now works for reports linked to a saved profile. Browser Back returns to the filtered library. Forward restores the still-open editor and its unsaved text in the same session.
- Step 40 · The open editor keeps unsaved text after a connection drop. Reconnect preserves Needs review. If the saved revision changed, reopening offers a choice between recovered text and the saved version. An offline reload can recover the open draft in its original tab after an online visit. Recovery accepts the exact pre-reload autosave while preserving the review prompt when another version has different text or status. First-time offline startup remains open. Open editors synchronize saved revisions and preserve local text on conflicts.
- Visual check · Both themes use #5940D8 on primary actions. Pricing fit 320, 360, 768 and 1440 px in Chromium. Firefox, Safari, real 200% browser zoom and in-app sharing still need verification.

## Local staging verification

- MariaDB migration, prefixed health and sitemap, and Home and Pricing share metadata passed. A local HTTPS proxy run verified production session cookie flags and trial access with payments disabled.
- Email verification, password reset and workspace invitation links worked with local mail capture. Verify delivery in real inboxes once staging SMTP is configured.
- Native Chromium 200% zoom passed on Product, Pricing, sample Documents and Sign in in both themes. A simulated Android viewport passed the Pricing layout and visible focus check.
- WebKit exposed a focused document control behind the bottom navigation at 320 × 360 px. Retests passed in both themes after the focus-scrolling fix. All 38 Playwright WebKit tests passed against local MariaDB after the fix. Physical Safari still needs a check.
- Firefox launched, but pages crashed in the test environment. Repeat the suite on a working Firefox installation. Complete screen-reader and actual in-app sharing checks on hosted staging.

## SOP review checkpoint

- The SOP guide uses four steps. Earlier saved guides keep their fields, and the old fifth step opens at the new final step.
- Documents can be marked Needs review. Owners approve. Starting a new draft preserves the approved revision in history. Restoring an earlier revision creates a new draft and checks for intervening edits.
- Each generated SOP section can be rewritten by hand in the editor. Business Memory is still selected when preparing the draft.
- Run `npm run db:init` on the target database before deploying. The migration adds the review status to documents and their saved revisions.
