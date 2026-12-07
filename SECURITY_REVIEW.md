# Release candidate security review

This review covers the local source and synthetic test environments. See [QA_REPORT.md](QA_REPORT.md) for the commands and results.

| Control | Local evidence |
| --- | --- |
| Authentication and access | Origin checks, hashed sessions and tokens, secure cookie attributes, role checks and tenant isolation tests |
| Data handling | Parameterized query inputs, JSON and file validation, safe text rendering, tenant-scoped imports and export |
| Resilience | Request and import size caps, per-process heavy endpoint gates, bounded SQL pool, provider timeouts, daily attempt budget and active reservation expiry |
| Provider boundaries | Optional Gemini, personal opt-out, bounded report response schema, Paddle signature, billing state and recovery checks |
| Lifecycle | Account export/deletion, email verification, password recovery and a synthetic database restore check |

Before processing real client or billing data, validate actual HTTPS and proxy behavior, mail delivery, provider contracts, backup credentials and restore rights, host monitoring and access controls. Exercise realistic worst-case data volumes for account export and load test staging across expected traffic shapes. Use a review independent of the implementation before accepting production exposure. Retain logs without secrets, report content or personal information. [Operator setup](DEPLOYMENT.md)
