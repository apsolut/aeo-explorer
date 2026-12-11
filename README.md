# AEO Explorer

Track how your brand shows up in AI answer engines (ChatGPT, Claude, Gemini, Perplexity, Grok and others).

Add the questions your customers ask, run them across several models, and see where your brand and your competitors are mentioned and cited.

## Features

- **Query monitor**: add brand-relevant prompts and run them across multiple models
- **Models and visibility**: performance per AI engine
- **Competitors**: tracked brands with share-of-voice
- **Citations**: where and how you are cited
- **Action plans**: generated recommendations
- **Workspaces**: organizations, members, invites and settings
- **Bring your own keys**: OpenRouter or direct OpenAI, Anthropic, Google, Perplexity and xAI keys, encrypted at rest

## Stack

- Next.js 16 (App Router) and React 19
- Better Auth (email and password, magic links, organizations)
- Drizzle ORM with LibSQL / Turso
- Vercel AI SDK
- Tailwind CSS v4 and shadcn/ui
- Recharts
- Vitest (unit tests) and Playwright (end-to-end tests)
- Biome (lint and format)

## Getting started

Requirements: Node.js 20 or newer and pnpm 9.

```bash
git clone https://github.com/apsolut/aeo-explorer.git
cd aeo-explorer
pnpm install
cp .env.example .env.local
```

Edit `.env.local`. The minimum for local development:

| Variable                   | Notes                                                                     |
| -------------------------- | ------------------------------------------------------------------------- |
| `TURSO_DATABASE_URL`       | `file:./local.db` for local development, a `libsql://` URL for production |
| `TURSO_AUTH_TOKEN`         | Only for a remote Turso database                                          |
| `BETTER_AUTH_SECRET`       | 32+ random characters (`openssl rand -base64 32`)                         |
| `AI_KEY_ENCRYPTION_SECRET` | Encrypts stored provider keys (`openssl rand -base64 32`)                 |
| `CRON_SECRET`              | Protects the background worker (`openssl rand -base64 24`)                |
| An AI provider key         | For example `OPENROUTER_API_KEY`                                          |
| `RESEND_API_KEY`           | Optional locally; emails fall back to the console                         |

`.env.example` documents every variable.

```bash
pnpm db:migrate
pnpm dev
```

Open http://localhost:5173, create an account, finish onboarding, add provider keys under **Settings, AI Providers**, then add queries under **Monitor**.

## Scripts

```bash
pnpm dev          # dev server on :5173
pnpm build
pnpm start
pnpm typecheck
pnpm lint
pnpm test         # unit tests
pnpm test:e2e     # Playwright
pnpm db:migrate
pnpm db:studio
pnpm db:seed
```

## Deployment

It is a standard Next.js app. On Vercel, import the repository, set the environment variables from `.env.example`, and deploy. Production needs a hosted Turso database; a local SQLite file is rejected at runtime. `vercel.json` registers an hourly cron for `/api/jobs/worker`, which requires `CRON_SECRET`. Health checks are at `/api/health` and `/api/health?db=1`.

## Managed and on-premise

AEO Explorer is free and open source: there are no paid plans, usage limits or license fees, and no payment code in this repository. If you would rather not run it yourself, [Seenlark](https://seenlark.com) is the managed option, available as a managed cloud or installed on-premise in your own environment.

## Bring your own AI (MCP) and built-in Ask AI

Every instance serves a read-only MCP server at `/api/mcp` (OAuth 2.1 with PKCE). In the app, **Tools → MCP** (`/app/<workspace>/mcp`) shows the endpoint, setup snippets for Claude Desktop, Cursor, Claude Code and generic clients, and the four tools it exposes: `list_workspaces`, `visibility_overview`, `brand_mentions`, `recent_citations`.

The built-in **Ask AI** chat is off by default, so a hosted instance spends no tokens on chat. Set `NEXT_PUBLIC_ENABLE_ASK_AI=true` (build time) to turn it back on.

## Public showcase limits (optional)

Self-hosted installs are unlimited by default; only the built-in safety caps apply (20 MCP calls per minute per user, 25 questions per workspace, 3 runs per 10 minutes). On a public demo, set `SHOWCASE_LIMITS_ENABLED=true` to tighten them:

| Variable                            | Default when enabled | What it limits                                                     |
| ----------------------------------- | -------------------- | ------------------------------------------------------------------ |
| `SHOWCASE_MCP_RPM`                  | 10                   | MCP tool calls per user per minute                                 |
| `SHOWCASE_MCP_DAILY_LIMIT`          | 200                  | MCP tool calls per user per day                                    |
| `SHOWCASE_MAX_ANSWERS_PER_RESPONSE` | 10                   | Rows returned per MCP tool call (a `limit` note is added when cut) |
| `SHOWCASE_MAX_QUESTIONS_PER_ORG`    | 10                   | Questions a workspace can track                                    |
| `SHOWCASE_DAILY_CHECKS_LIMIT`       | 20                   | Question checks per workspace per day                              |

Set any number to `0` to switch that one cap off. Workspaces in `DEMO_PROTECTED_ORG_IDS` skip the question and daily-check caps. Limits use the shared Upstash limiter, which is required in production.

## Legal pages: operator details

The imprint, privacy policy and terms read the operator's details from optional environment
variables, so the repository contains no personal address. When a variable is unset, the pages show a
neutral placeholder such as `[Operator Name]`, `[Street Address]`, `[City, Postal Code]`, `[Country]`
or `legal@example.com`.

For a live deployment, set these in your hosting provider (for example Vercel → Settings →
Environment Variables) and redeploy, because `NEXT_PUBLIC_*` values are baked in at build time:

| Variable                             | Shown as                                        |
| ------------------------------------ | ----------------------------------------------- |
| `NEXT_PUBLIC_LEGAL_OPERATOR_NAME`    | Operator / controller name                      |
| `NEXT_PUBLIC_LEGAL_STREET`           | Street and number                               |
| `NEXT_PUBLIC_LEGAL_CITY_POSTAL_CODE` | Postal code and city                            |
| `NEXT_PUBLIC_LEGAL_COUNTRY`          | Country                                         |
| `NEXT_PUBLIC_LEGAL_EMAIL`            | Legal contact email                             |
| `NEXT_PUBLIC_LEGAL_PHONE`            | Optional; the phone line is hidden when unset   |
| `NEXT_PUBLIC_LEGAL_WEBSITE`          | Optional; the website line is hidden when unset |

A German imprint (§5 DDG) needs a real name and postal address, so fill these in before going live.

## License

MIT. See [LICENSE](./LICENSE).
