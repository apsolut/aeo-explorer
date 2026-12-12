# Security Policy

## Supported versions

Only the latest commit on the `main` branch is supported. Fixes are released there; please upgrade before reporting an issue you hit on an older commit.

## Reporting a vulnerability

Please do **not** open a public GitHub issue for security problems.

Report privately in one of these ways:

- **GitHub Security Advisories:** open a private report via [Security → Report a vulnerability](https://github.com/apsolut/aeo-explorer/security/advisories/new) on this repository (preferred).
- **Email:** [hello@aeo-explorer.de](mailto:hello@aeo-explorer.de) with the subject `Security: AEO Explorer`.

Include as much as you can:

- a description of the issue and its impact,
- the affected file, route, or component,
- steps to reproduce or a proof of concept,
- the commit SHA or version you tested.

## What to expect

- **Acknowledgement** within 3 business days.
- **Initial assessment** (confirmed / not a vulnerability / need more info) within 7 business days.
- **Fix and disclosure:** we aim to fix confirmed issues promptly and will coordinate a disclosure date with you. We are happy to credit reporters who want to be named.

## Scope

In scope: this repository's code, including authentication, workspace tenancy/isolation, the read-only MCP server and its OAuth endpoints, API routes, and background jobs.

Out of scope: vulnerabilities in third-party services or AI providers, denial of service from volumetric traffic, and issues that require a compromised machine or browser. Findings on the public demo at https://www.aeo-explorer.de are welcome, but please test only with your own account and do not access other users' data.

## Self-hosting notes

Keep dependencies up to date (`pnpm audit`), set strong values for `BETTER_AUTH_SECRET`, `AI_KEY_ENCRYPTION_SECRET` and `CRON_SECRET`, and run database migrations after upgrading (`pnpm db:migrate`).
