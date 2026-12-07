# ScribeOps manual staging QA

Record the build commit, staging URL, browser/device, test account role, and pass/fail evidence. Use synthetic documents and test inboxes. Payments stay disabled.

- [ ] Open Product and Pricing. Start the trial and sign up without card fields. Check validation, sign-in, sign-out, and expired-trial read-only access.
- [ ] Request verification and open the received link. Verify it is single-use, the recipient is correct, and Settings only shows the global queue status to the configured verified owner.
- [ ] Request a password reset for a known and an unknown address. Compare public responses. Use the real link, confirm the old password stops working, and test expired and reused tokens.
- [ ] Invite an editor and viewer. Confirm the inbox delivery, the account binding, acceptance, and role restrictions. Try another account and a reused invite.
- [ ] Create a trial operations draft and a client report. Test all trial slots, local templates, manual metrics, calculated comparisons, approvals, archive/undo, and branded PDF export where allowed.
- [ ] On a private fixture with Business entitlement, seed an account at 499 operations and 299 reports. Use the authenticated draft and report builders to reach 500 and 300. Confirm the structured 429, both remaining counts, reset date, and unaffected local templates.
- [ ] Test one account across two Business workspaces and another account in the same workspace. Check month rollover and switching out of and back into Business in the synthetic fixture. Run the last-slot attempt concurrently.
- [ ] Open the same draft in two tabs and a second signed-in account. Save different edits at once, inspect the conflict prompt, and verify both versions remain available. Repeat with a dropped connection, offline reload, and rapid sequential saves.
- [ ] With tiering off, import real CSV, values-only XLSX, and selectable-text PDF files at or below 2 MB and reject files just above it. Test malformed format, interruption, and cleanup.
- [ ] In isolated staging only, exercise 5, 25, and 100 MB boundaries with a valid fixture of each format, then one byte above each entitlement. Record HTTP status, proxy behavior, app CPU, peak RSS, duration, and temporary disk use. Include realistic non-padded files and concurrent requests.
- [ ] Exercise the mail queue via a controlled SMTP test inbox or approved capture transport. Verify five enqueues per actor per 15 minutes, retry delays, and no more than 10 attempts in 60 seconds or 100 in 24 hours. Confirm the admin warning at 80 attempts.
- [ ] Check Chromium, Firefox, Safari on iPhone, Android Chrome, keyboard and screen-reader navigation, native 200% zoom, and real chat-app share previews. Complete the project’s full 42-step walkthrough before sign-off.
