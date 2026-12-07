# ScribeOps release candidate

ScribeOps is a workspace for guided operations documents, client reports, Business Memory, team permissions and approved branded PDFs.

1. Install Node.js 24 and create a disposable MySQL 8.4 or MariaDB 11.8 database.
2. In the directory with `package.json`, run `npm ci`. Set `DATABASE_URL` and the exact browser origin in `APP_ORIGIN`. See `env.example` and [STAGING.md](STAGING.md).
3. Run `npm run db:init`. For a bundled local run, run `npm run build` and `npm start` with `APP_ORIGIN=http://127.0.0.1:3001`. For Vite development, set `APP_ORIGIN` to the Vite origin and run `npm run dev` alongside the API.
4. Open `?workspace=1` for sign-in or `?site=product` for public pages. The default root is a labeled synthetic demo when public-home redirection is disabled.

- [User guide](USER_GUIDE.md)
- [Administrator guide](ADMIN_GUIDE.md)
- [Hostinger staging guide](DEPLOYMENT.md)
- [Design coverage](DESIGN_COVERAGE.md)
- [QA results](QA_REPORT.md)
- [Launch checklist](RELEASE.md)

Product identity and accent colors are configurable in `src/brand.ts`. Workspace PDF branding is managed in Settings.

### Public website and support

The production service serves the public homepage at `/`, pricing at `/pricing`, policies at `/policies`, help at `/help`, and contact at `/contact`. Open `/?demo=1` for the sample workspace and `/?workspace=1` for the signed-in workspace. Existing public query links still work.

Set `SMTP_URL` and `MAIL_FROM` to deliver support and custom plan messages. Set `SUPPORT_EMAIL` on the server and, if changing the displayed address, set the same `VITE_SUPPORT_EMAIL` before building. The forms show a direct email option if the mail service is unavailable. Submit a test message from each form on staging before launch.

Pricing and trial defaults are in `config/commercial.json`. The current import limit is 2 MB. Paddle's sandbox setup, price IDs and webhook destination are documented in [PADDLE.md](PADDLE.md).

### Google sign-in

Create a Google OAuth **Web application** client and register `APP_ORIGIN/api/auth/google/callback` as an authorized redirect URI, with the actual origin in place of `APP_ORIGIN`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the server. The button is visible when both values are configured. It signs in users who already have a verified ScribeOps account with the same Gmail address. New users first create a ScribeOps account and verify their email. Password recovery requires SMTP.

### Launch without payments

Set `SITE_URL` to the exact HTTPS origin, or use the existing `APP_ORIGIN` override. Configure `DATABASE_URL`, run `npm run db:init`, then start with `npm start`. `GET /health` returns plain `ok`. The Dockerfile uses the same build and start commands. Terminate HTTPS at the host or a reverse proxy. Set `BASE_PATH=/scribeops` if the service runs under a path, and configure the proxy to pass that prefix through to the app. Include the prefix in webhook and Google callback URLs.

Payments default to off. New workspaces have a seven-day trial with room for three operations documents and two reports. Existing trial documents count against the limit, including archived documents. Permanent deletion frees a slot. After the trial, documents can still be opened, exported if approved, and deleted by an owner. `TRIAL_ENABLED=false` is for development and test installations.

#### Add Paddle later

Verify the account and domain, create the three monthly products in sandbox, and configure the client token, API key, price IDs, and webhook secret. Register the staging webhook at `/api/paddle/webhook`. Run through billing and webhook tests before repeating setup with production keys. Set `PAYMENTS_ENABLED=true` only on a configured installation.
