# Architecture

The React and TypeScript frontend builds with Vite and Tailwind. Express serves the static app and same-origin JSON API. Feature modules share a bounded MySQL-compatible pool. Hostinger staging has been modeled locally with Node.js 24, a reverse proxy and MariaDB 11.8. The app uses no always-running background workers. File parsing workers live for one request and have size, time and concurrency limits.

## Data and authorization

- Accounts use salted password hashes and opaque sessions stored by digest. Email verification and recovery token digests are independent. Cookie settings depend on the validated HTTPS origin.
- Every workspace route resolves active membership on the server before querying tenant data. API writes enforce role and billing access. Verified email gates new checkout and Gemini.
- Business Memory, report data, guide progress, document text and revision snapshots use separate tenant-scoped records. Revision counters prevent competing edits from silently overwriting saved data.
- The report engine calculates figures with fixed-point decimal arithmetic. Model-generated recommendations are enums associated with specific computed KPI indices.
- Known provider attempts reserve a daily deployment slot. A workspace draft is counted after a response passes validation, with an expiring reservation during the call.
- Paddle webhooks validate the signature over raw data and reconcile billing state separately from customer redirects. Idempotence and stale-event checks are tested against simulated provider traffic.

Private data stays in the database or in transient server processing. Application assets live in `dist/`. Backups, mail capture and credentials belong outside the public directory and ZIP files.
