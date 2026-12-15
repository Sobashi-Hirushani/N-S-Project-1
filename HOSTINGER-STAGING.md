# Private Hostinger staging

## Provision

1. Choose a dedicated HTTPS staging subdomain. Restrict it to test users with a host-supported access control or an authenticated gateway before inviting testers. Use synthetic accounts and files.
2. Create a separate MariaDB database and a dedicated database user in hPanel. Limit its grants to that database. Keep production credentials out of staging. Save any existing staging backup before deploying.
3. Deploy the source ZIP as a Hostinger Node.js app using Node.js 24. Build with `npm ci && npm run build` and start with `npm start` or entry point `server/start.mjs`. Run one app process for the first staging pass. Confirm that the provider installs development dependencies for the build.
4. Record the actual MariaDB version, Node runtime, upload body limit, proxy timeout, and any shared account resource limits visible in hPanel. Test the proxy rather than assuming it accepts 100 MB.

## Environment

| Setting | Value or source |
| --- | --- |
| `NODE_ENV` | `production` |
| `SITE_URL` | Exact HTTPS origin of the private staging subdomain. `APP_ORIGIN`, if set, must describe the same origin. |
| `DATABASE_URL` | Staging MariaDB connection URI. Percent-encode special characters in credentials. Use `DATABASE_CA_FILE` when required by the database provider. |
| `APP_BIND`, `PORT`, `BASE_PATH` | Bind to `0.0.0.0`. Use the assigned port. Leave the prefix empty for a standalone subdomain. |
| `PAYMENTS_ENABLED` | `false`. Leave payment provider settings empty. |
| `TIERED_UPLOADS_ENABLED` | `false` for the first deployment. The active cap is 2 MB. Pricing labels 5, 25, and 100 MB as planned and subject to staging results. |
| `UPLOAD_LIMIT_STARTER_MB`, `UPLOAD_LIMIT_PROFESSIONAL_MB`, `UPLOAD_LIMIT_BUSINESS_MB` | 5, 25, and 100 for isolated testing only. A private fixture must have the matching server-side entitlement. Do not enable paid checkout to run upload tests. |
| `UPLOAD_TEMP_DIR` | Optional private writable directory outside the app’s public files. An empty value uses the Node system temporary directory. Verify storage and permissions. |
| `SMTP_URL`, `MAIL_FROM`, `SUPPORT_EMAIL` | Approved staging SMTP endpoint, sender, and monitored support inbox. Verify SPF and DKIM. |
| `MAIL_QUEUE_ENCRYPTION_KEY` | Stable secret consisting of 64 hexadecimal characters. Generate with `openssl rand -hex 32` and store it in the host’s secret settings. Keep it across restarts and rollbacks. |
| `MAIL_QUEUE_ADMIN_EMAIL` | Email of the verified workspace owner authorized to see deployment mail quota in Settings. |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_GLOBAL_DAILY_LIMIT` | Optional staging AI configuration. Set both the key and an explicit model when enabling AI. Leave the daily guard enabled. Use fake Gemini responses for automated allowance tests. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional. Configure the staging redirect origin if testing Google sign-in. |

## Migrate and smoke test

- Run `npm run db:init` once with the staging environment from an authorized shell. If the host only offers an app startup command, set `DB_MIGRATE_ON_START=1` for one deployment on one process, verify the migration finished, then remove the flag. The migrations preserve legacy workspace usage and add Business counters, the mail outbox, and document save records. Production requires the HTTPS origin and a working MariaDB database. It refuses to start when the database or required schema is unavailable.
- Check that `GET /healthz` returns HTTP 200 with the migrated database connected, sign in, and run [manual QA](STAGING-MANUAL-QA.md). Confirm HTTPS session cookies, strict membership checks, the 2 MB upload cap, and the paid-plans placeholder.
- Confirm Node stays running long enough for the internal queue worker to dispatch. The worker counts send attempts in rolling 60-second and 24-hour windows. Other sites sharing the same Hostinger mail allowance can reduce available capacity. An SMTP timeout can occur after a provider accepted a message. A retry uses the same token and can result in a duplicate email.
- Use [the upload benchmark](UPLOAD-BENCHMARK.md) and the real authenticated upload route to test the plan. Capture both parser metrics and end-to-end proxy behavior before enabling a tier.

## Roll back

1. Pause staging traffic and capture a current database backup while retaining the pre-deploy backup and previous source ZIP. Preserve the mail encryption key and keep the staging database separate.
2. For an application rollback, stop the new app and deploy the previous tested source ZIP with its supported configuration. The new migration tables are additive. Check the prior app against a restored copy before pointing it at current staging data. Never downgrade by dropping tables in place.
3. If a restore is needed, restore to a separate database first. Verify login, document revisions, report data, legacy usage, and queue state. Only switch after the staging owner accepts any data that would be lost since the backup. Drain or review queued test mail before re-enabling SMTP or rotating the key.
4. Repeat health, sign-in, trial, and mail smoke checks before restoring staging access.
