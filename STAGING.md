# Run the private staging workspace locally

Use Node.js 24 and a dedicated development database. The production database account should have only the permissions it needs. Keep migration credentials and runtime credentials separate in a deployed environment.

1. Run `npm ci`.
2. Create an empty MySQL database and its development user.
3. Set `DATABASE_URL` to the MySQL connection URL and `APP_ORIGIN` to `http://localhost:5173` in the terminal that starts the backend. Use a terminal environment or an ignored local env file and keep values out of the ZIP. If your database uses TLS with a trusted server name, set `DATABASE_CA_FILE` to its CA PEM. A local MySQL container using `caching_sha2_password` can use a trusted copy of its public authentication key via `DATABASE_SERVER_KEY_FILE`. This option is restricted to loopback development.
4. Run `npm run db:init`, followed by `npm run api`. Keep the API at `127.0.0.1:3001` for the Vite proxy.
5. In another terminal, run `npm run dev`. Open `http://localhost:5173/?workspace=1` and choose **Create a workspace**. Use synthetic data only.
6. From the workspace, save Business Memory, create a draft and approve it. Sign out and sign back in to verify persistence.

For integration tests, start the API with `APP_ORIGIN=http://127.0.0.1:4173` and use a disposable database. Run `npm run build` and `WORKSPACE_INTEGRATION=1 npx playwright test`. Use `CHROMIUM_PATH=/usr/bin/chromium` if using the system Chromium. The test suite creates disposable database accounts. Browser-only checks still run when the integration flag is unset.

For a staging host, build with `npm run build` and run `npm run api` as the Node service. The API serves the production build and uses same-origin routes. Route requests through the host’s HTTPS entry point, use an exact HTTPS `APP_ORIGIN`, and set `NODE_ENV=production`. Verify Hostinger’s process entrypoint and port configuration before deploying. The app includes a configurable Paddle integration. See [PADDLE.md](PADDLE.md) before enabling it. Production account recovery remains open.

To point Vite at an alternate local backend port, set `WORKSPACE_API_URL=http://127.0.0.1:3002` before starting Vite or the browser suite. Configure the API origin to the browser's actual origin. The billing integration test uses `BILLING_TEST_DATABASE_URL` and a database already initialized with `npm run db:init`. Run `node --test server/billing.test.mjs`. The provider responses in this test are simulated.

Apply `npm run db:init` before replacing the running API with 1.0.1. Configure `BUSINESS_MONTHLY_AI_LIMIT` and the existing SMTP variables before testing Gemini and checkout. The verification capture option is for isolated local development. Confirm the final Hostinger reverse proxy forwards client IPs safely before changing Express proxy trust, since the default IP-based limit applies to the directly connected peer.

Before using a Gemini project commercially, verify the selected model’s current token prices, quotas, geographic requirements and applicable data terms. The deployment has no default live Gemini model or billing commitment. Confirm account-specific budget and data handling. [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) [Gemini API terms](https://ai.google.dev/gemini-api/terms)

For managed hosting, use [DEPLOYMENT.md](DEPLOYMENT.md) and `env.example`. Local verification covers MySQL 8.4 and MariaDB 11.8.10 under the Node.js 24 runtime.
