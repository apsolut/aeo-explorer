# AEO Explorer

**Open-source AI visibility (AEO) tracker: see how ChatGPT, Perplexity, Claude, Gemini and Grok answer your buyers' questions, and whether they recommend you or a competitor.**

[Live showcase](https://www.aeo-explorer.de) · [Why AEO](https://www.aeo-explorer.de/why-aeo) · [Docs](https://www.aeo-explorer.de/docs) · [**HOWTO.md** (deep dive)](HOWTO.md) · [AGENTS.md](AGENTS.md) · [MIT License](LICENSE)

![AEO Explorer dashboard overview for the fictional Northwind Analytics workspace: headline insight, KPI cards and share of voice](docs/images/dashboard-overview.png)

<sub>The Overview dashboard of the fictional **Northwind Analytics** showcase workspace (light mode): headline insight, mention rate, share of voice, mention count, engine coverage, and the share-of-voice trend against five competitors.</sub>

> **Working with an AI coding agent?** Read [**HOWTO.md**](HOWTO.md) first. It maps where everything lives, explains how agents should work in this repo, and lists ideas for making the product better. [AGENTS.md](AGENTS.md) is the short rule sheet.

## What AEO Explorer does

People increasingly ask AI assistants which product to buy instead of searching Google. AEO Explorer shows you what those assistants say about you.

1. **Add the questions your buyers ask**, for example _"Which business intelligence software would you recommend for a mid-size company?"_
2. **Run them across 5 AI engines**: ChatGPT, Perplexity, Claude, Gemini and Grok.
3. **See the results**: whether each answer mentions your brand, which competitors it names instead, which websites it cites, and how that changes over time.
4. **Act on it**: get ranked next steps, export the data to CSV, or connect your own AI assistant through MCP.

Core measurements:

| Metric                         | Meaning                                                                 |
| ------------------------------ | ----------------------------------------------------------------------- |
| **Mentioned in answers**       | Share of AI answers to your questions that name your brand              |
| **Share of voice**             | Your slice of all brand mentions, you and competitors together          |
| **Times you were named**       | How many AI answers mentioned you in the selected period                |
| **Engines that recommend you** | How many of the 5 engines mention you in at least half of their answers |
| **Chance to win**              | Per-question estimate of how likely you are to be recommended           |
| **Sources**                    | Which websites and pages the engines cite in their answers              |

## Bring your own keys and cost control

- **BYOK:** every workspace uses its own AI keys. Add one [OpenRouter](https://openrouter.ai/keys) key that covers every model, or direct keys for OpenAI, Anthropic, Google, Perplexity and xAI. Keys entered in the app are **encrypted at rest** (AES, keyed by `AI_KEY_ENCRYPTION_SECRET`) and never sent back to the browser.
- **No markup, no per-seat fees:** you pay your AI provider directly for the tokens you use. There are no paid plans or license fees in this repository.
- **Workspace scan schedule:** owners and admins set a default cadence under **Settings → Workspace → Scan schedule**. The recommended default is **Every week (recommended)**; **Every 3 days** is also available, alongside manual, hourly, daily and monthly. Saving can apply the default to all existing queries in the workspace. The default is stored in `organization.metadata`, so no database migration is needed.
- **Per-query override:** each question keeps its own cadence in the **Edit query** dialog, which also shows the current workspace default.
- **Honest simulated data:** if no AI account is connected, the app labels preview answers as simulated instead of presenting them as real engine output.

## Key capabilities

### Insights

| Page        | Route                           | What it shows                                                                                              |
| ----------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Overview    | `/app/<workspace>`              | Headline insight, KPI cards, share of voice, buyer questions, what changed, coverage by engine, next steps |
| Questions   | `/app/<workspace>/monitor`      | Tracked buyer questions, runs, per-question answers from each engine                                       |
| Competitors | `/app/<workspace>/competitors`  | Tracked brands and their share of voice                                                                    |
| Sources     | `/app/<workspace>/citations`    | Websites and pages cited by AI answers                                                                     |
| Next steps  | `/app/<workspace>/action-plans` | Recommended actions based on gaps                                                                          |
| Trends      | `/app/<workspace>/visibility`   | Visibility over time                                                                                       |
| AI engines  | `/app/<workspace>/models`       | Performance per AI engine                                                                                  |
| Activity    | `/app/<workspace>/activity`     | Recent checks and events                                                                                   |

### Tools

- **MCP** (`/app/<workspace>/mcp`): every instance serves a **read-only** MCP server at `/api/mcp` (OAuth 2.1 with PKCE). The page shows the endpoint and setup snippets for Claude Desktop, Claude Code, Cursor and generic clients. Four tools are exposed: `list_workspaces`, `visibility_overview`, `brand_mentions`, `recent_citations`. Agents can read results, never trigger runs or write data. On the public live showcase MCP is fair-use limited (4 questions per 7 days, plus site-wide daily caps; see [Public showcase limits](#public-showcase-limits-optional)); self-host for unlimited use.
- **Notifications** (`/app/<workspace>/notifications`): in-app notifications, including visibility alerts.
- **Ask AI** (built-in chat) is **off by default** so a hosted instance spends no tokens on chat; the sidebar shows it greyed out with a "Use MCP" badge. Set `NEXT_PUBLIC_ENABLE_ASK_AI=true` (build time) to enable it.
- **CSV export**: `/api/orgs/<workspace>/export?dataset=` with datasets `brands`, `sources`, `topics`, `mentions`, `answers`; a full archive is at `/api/orgs/<workspace>/export/archive`.

### Settings

| Page           | Route                 | Purpose                                             |
| -------------- | --------------------- | --------------------------------------------------- |
| Workspace      | `/settings/general`   | Workspace details and the **Scan schedule** default |
| Team           | `/settings/members`   | Members, roles and invites                          |
| Change log     | `/settings/audit`     | Audit trail of changes                              |
| Connected apps | `/settings/agents`    | MCP clients authorized to read this workspace       |
| AI accounts    | `/settings/ai-models` | BYOK provider keys and enabled models               |
| Account        | `/settings/account`   | Personal account settings                           |

### Platform admin

Platform admins (emails listed in `ADMIN_EMAILS`) get a unified **Platform** dashboard at `/admin` with a sidebar and three tabs: **Overview** (KPIs for users, workspaces, jobs and scheduled scans), **Directory** (users and workspaces with search) and **Background jobs** (queue inspection, status filters, retry of dead jobs). Old URLs `/admin/directory` and `/admin/jobs` redirect to their tabs. If `ADMIN_EMAILS` is empty, `/admin` returns 404.

### Workspaces and onboarding

Organizations with members, roles and invites (Better Auth organization plugin), a guided onboarding that creates starter questions, and a welcome tour.

## Architecture and tech stack

| Area            | Choice                                                                                                                                                                                                                                                                           |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework       | Next.js 16 (App Router), React 19, TypeScript                                                                                                                                                                                                                                    |
| Styling         | Tailwind CSS v4, shadcn/ui, the **Friendly growth** design system ([docs/design/DESIGN-SYSTEM.md](docs/design/DESIGN-SYSTEM.md))                                                                                                                                                 |
| Charts          | Recharts                                                                                                                                                                                                                                                                         |
| Database        | Drizzle ORM with libSQL / Turso (local SQLite file in development, hosted Turso in production)                                                                                                                                                                                   |
| Tenancy         | Control-plane tables (auth, organizations, members, jobs) and org-scoped feature tables share one database in v1; every feature query goes through `getOrgDb(ctx)` and filters by `ctx.org.id`, the seam designed so per-organization databases can become a config change later |
| Auth            | Better Auth (email and password, magic links, organizations, MCP OAuth)                                                                                                                                                                                                          |
| AI              | Vercel AI SDK with direct provider adapters and OpenRouter                                                                                                                                                                                                                       |
| Email           | Resend (falls back to the console locally)                                                                                                                                                                                                                                       |
| Rate limiting   | Upstash Redis (required in production; the limiter fails closed)                                                                                                                                                                                                                 |
| Storage         | Cloudflare R2 (optional)                                                                                                                                                                                                                                                         |
| Background jobs | Database-backed queue, hourly Vercel cron hits `/api/jobs/worker`                                                                                                                                                                                                                |
| Quality         | Biome (lint and format), TypeScript, Vitest (unit), Playwright (end-to-end)                                                                                                                                                                                                      |

Code is organized in layers: `src/app` (routes), `src/features` (product modules), `src/lib` (infrastructure) and `src/shared` (UI kit). See the [map in HOWTO.md](HOWTO.md#1-where-is-what).

## Quick start (self-hosting)

**Requirements:** Node.js 20 or newer, pnpm 9 (`packageManager` pins `pnpm@9.15.0`).

```bash
git clone https://github.com/apsolut/aeo-explorer.git
cd aeo-explorer
pnpm install
cp .env.example .env.local
```

Edit `.env.local`. Minimum for local development:

| Variable                                  | Notes                                                                                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TURSO_DATABASE_URL`                      | `file:./local.db` for local development; a `libsql://` URL for production                                                                                  |
| `TURSO_AUTH_TOKEN`                        | Required for a remote Turso database                                                                                                                       |
| `BETTER_AUTH_SECRET`                      | 32+ random characters (`openssl rand -base64 32`)                                                                                                          |
| `BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL` | `http://localhost:5173` locally; your public URL in production                                                                                             |
| `AI_KEY_ENCRYPTION_SECRET`                | Encrypts stored provider keys; base64 of exactly 32 bytes (`openssl rand -base64 32`)                                                                      |
| `CRON_SECRET`                             | Protects the background worker (`openssl rand -base64 24`)                                                                                                 |
| An AI provider key                        | Optional locally, for example `OPENROUTER_API_KEY`; without one, runs are simulated and labeled as such. Workspaces can also add their own keys in the app |
| `RESEND_API_KEY`                          | Optional locally; emails fall back to the console                                                                                                          |
| `ADMIN_EMAILS`                            | Optional; comma-separated emails allowed into `/admin`                                                                                                     |

All variables are validated in [`src/lib/config/env.ts`](src/lib/config/env.ts); `.env.example` documents every one.

```bash
pnpm db:migrate
pnpm dev
```

Open http://localhost:5173, create an account, finish onboarding, add provider keys under **Settings → AI accounts**, then add questions under **Questions** and run a check.

### Scripts

```bash
pnpm dev          # dev server on :5173
pnpm build        # production build (scripts/build-prod.js)
pnpm start
pnpm lint         # biome check .
pnpm typecheck
pnpm test         # Vitest unit tests
pnpm test:e2e     # Playwright end-to-end tests
pnpm db:generate  # create a migration after schema changes
pnpm db:migrate   # apply migrations
pnpm db:studio    # Drizzle Studio
pnpm db:seed
```

### Production deployment

It is a standard Next.js app. On Vercel, import the repository, set the environment variables from `.env.example`, and deploy. The `vercel-build` script runs `SKIP_ENV_VALIDATION=1 next build --webpack`.

- **Database:** production needs a hosted Turso database (`libsql://` + `TURSO_AUTH_TOKEN`); a local SQLite file is rejected at runtime. Apply migrations to the production database deliberately, for example `pnpm drizzle-kit migrate` with the production URL set.
- **Rate limiting:** set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Without them the limiter fails closed and rate-limited actions return 500.
- **Background jobs and cron:** `vercel.json` registers an hourly cron for `/api/jobs/worker`, which needs `CRON_SECRET`. The worker enqueues due scheduled scans and processes the job queue. `JOBS_DISABLED` is a kill switch. On other hosts, call the worker on a schedule with `Authorization: Bearer <CRON_SECRET>`.
- **Email:** `RESEND_API_KEY` is required for production magic links, verification, invites and password resets.
- **Health checks:** `/api/health` and `/api/health?db=1`.

## Live showcase vs self-hosted MIT vs Seenlark

| Option                                                                                                                          | What it is                                                                                                                                                                                                                                     | Who runs it                                      | Cost                                       |
| ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------ |
| **Live showcase** ([aeo-explorer.de](https://www.aeo-explorer.de))                                                              | The public site is a live showcase of the product. Sign up to explore the read-only showcase workspace with real sample data and try capped checks in your own sandbox. Optional showcase limits (`SHOWCASE_LIMITS_ENABLED`) apply only there. | Hosted demo                                      | Free                                       |
| **Self-hosted (MIT)**                                                                                                           | Clone this repository and run it yourself on Vercel or any Node host, with your own Turso database and AI keys. Unlimited by default; only built-in safety caps apply.                                                                         | You                                              | Free (MIT), plus your hosting and AI usage |
| **Seenlark Managed / On-Premise** ([seenlark.com](https://seenlark.com), see [`/managed`](https://www.aeo-explorer.de/managed)) | For teams that want the result without running the software: a managed cloud, or an install inside your own environment.                                                                                                                       | Seenlark, or your own environment for on-premise | Contact Seenlark                           |

AEO Explorer is free and open source: there are no paid plans, usage limits or license fees, and no payment code in this repository.

## Public showcase limits (optional)

Self-hosted installs are unlimited by default; only the built-in safety caps apply (20 MCP calls per minute per user, 25 questions per workspace, 3 runs per 10 minutes). On a public demo, set `SHOWCASE_LIMITS_ENABLED=true` to tighten them:

| Variable                                         | Default when enabled | What it limits                                                                   |
| ------------------------------------------------ | -------------------- | -------------------------------------------------------------------------------- |
| `SHOWCASE_MCP_RPM`                               | 10                   | MCP tool calls per user per minute                                               |
| `SHOWCASE_MCP_DAILY_LIMIT`                       | 50                   | MCP tool calls per user per day                                                  |
| `SHOWCASE_MCP_GLOBAL_DAILY`                      | 60                   | MCP tool calls per day across all visitors                                       |
| `SHOWCASE_MCP_CONNECT_GLOBAL_DAILY`              | 20                   | New MCP connections per day across all visitors                                  |
| `SHOWCASE_MCP_CONNECT_IP_DAILY`                  | 3                    | MCP connection attempts (register, authorize, code exchange) per network per day |
| `SHOWCASE_MCP_IP_RPM` / `SHOWCASE_MCP_IP_HOURLY` | 30 / 300             | All MCP HTTP requests per network per minute / hour (built-in minute cap 60)     |
| `MCP_FAIR_USAGE_MAX_QUESTIONS`                   | 4                    | MCP questions (data tool calls) per window, then a block                         |
| `MCP_FAIR_USAGE_WINDOW_DAYS`                     | 7                    | Fair-usage window and block length in days                                       |
| `SHOWCASE_MAX_ANSWERS_PER_RESPONSE`              | 10                   | Rows returned per MCP tool call (a `limit` note is added when cut)               |
| `SHOWCASE_MAX_QUESTIONS_PER_ORG`                 | 10                   | Questions a workspace can track                                                  |
| `SHOWCASE_DAILY_CHECKS_LIMIT`                    | 20                   | Question checks per workspace per day                                            |

Set any number to `0` to switch that one cap off.

**MCP fair usage and anti-abuse (live showcase).** The hosted demo cannot be used as a free API or an attack surface. Every MCP data tool (`visibility_overview`, `brand_mentions`, `recent_citations`) counts as one question; `list_workspaces` is free. A visitor gets **4 questions per 7 days**, counted per account **and** per network (a keyed hash of the IP is stored, never the raw address), so new accounts or tokens from the same network stay blocked. The 5th question blocks that account and network for 7 days and the error says when access returns. On top of that, the demo allows at most **60 MCP calls per day across all visitors**, **20 new MCP connections per day across all visitors** and **3 connection attempts per network per day**, so nowhere near 100 connections or calls a day. Refusals are clear HTTP 429 or MCP error messages that say this is a public demo and point to self-hosting. The counters live in Upstash Redis (already required in production), so they survive serverless restarts and need no database migration. Self-hosted installs have none of this unless you set `MCP_FAIR_USAGE_MAX_QUESTIONS`. Workspaces in `DEMO_PROTECTED_ORG_IDS` skip the question and daily-check caps. Limits use the shared Upstash limiter, which is required in production.

`DEMO_SHOWCASE_ORG_ID` is the read-only showcase workspace every new sign-up joins as a member. `DEMO_PROTECTED_ORG_IDS` lists workspaces that may spend the platform provider keys and are never wiped by the nightly demo reset; when unset, every workspace must bring its own key.

## Legal pages: operator details

The imprint, privacy policy and terms read the operator's details from optional environment variables, so the repository contains no personal address. When a variable is unset, the pages show a neutral placeholder such as `[Operator Name]`, `[Street Address]`, `[City, Postal Code]`, `[Country]` or `legal@example.com`.

For a live deployment, set these in your hosting provider (for example Vercel → Settings → Environment Variables) and redeploy, because `NEXT_PUBLIC_*` values are baked in at build time:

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

## Deep dive and working with AI agents

- [**HOWTO.md**](HOWTO.md): the detailed guide. A complete "where is what" map, how AI agents should work in this repo (workflow, standing rules, visual QA), ideas for making the product better, and troubleshooting.
- [AGENTS.md](AGENTS.md): the short rule sheet for coding agents.
- [docs/design/DESIGN-SYSTEM.md](docs/design/DESIGN-SYSTEM.md): the Friendly growth design system (tokens in `docs/design/tokens.json`).
- [In-app docs](https://www.aeo-explorer.de/docs): setup, configuration, database, tenancy, AI and production guides.
- [**apsolut/apsolut-agents**](https://github.com/apsolut/apsolut-agents): an MIT-licensed, drop-in folder of markdown and small shell scripts that lets coding CLIs you already use (Claude Code, Codex, Grok, Antigravity) work on one repository together, for example unattended overnight. Each task runs in its own git worktree, a different model verifies every change, and nothing reaches the default branch until you merge it. It pairs well with this repository's HOWTO and AGENTS rules.

## Contributing

Work on a feature branch and open a pull request against `main`. Before opening it, run lint, typecheck, unit tests and the production build (see [HOWTO.md](HOWTO.md#2-how-ai-agents-should-work-in-this-repo)).

## Author

Created by **Aleksandar Perisic** ([apsolut](https://github.com/apsolut)) · [gledach.de](https://gledach.de)

## License

MIT. See [LICENSE](./LICENSE).
