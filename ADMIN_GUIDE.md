# Administrator guide

- Follow [DEPLOYMENT.md](DEPLOYMENT.md) for an isolated Hostinger staging app, private database and verified HTTPS setup. Keep service credentials out of the archive and configuration examples.
- Start on Node.js 24 with `npm start`. Apply migrations with `npm run db:init` or the documented one-time staging startup flag. Save migration and startup logs.
- Review usage by plan and set the Business monthly allowance and Gemini global attempt budget. Configure Google project quotas and budgets separately. Review model and provider terms before enabling the external service.
- Configure SMTP and verify ownership and reset mail with synthetic accounts. Configure the support address at build time.
- Stage Paddle with verified seller details, checkout prices and webhook event reconciliation. See [PADDLE.md](PADDLE.md). Live activation requires founder approval.
- Monitor health, process resources and provider failures. Keep encrypted backups and test a restore to an isolated database. Use the launch checklist in [RELEASE.md](RELEASE.md) before accepting real data or payment.
