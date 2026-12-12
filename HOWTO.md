# HOWTO: AEO Explorer

The detailed handbook for people and AI coding agents working on AEO Explorer. It goes deeper than [AGENTS.md](AGENTS.md), which stays the short rule sheet, and complements the [README](README.md).

Contents

1. [Where is what](#1-where-is-what)
2. [How AI agents should work in this repo](#2-how-ai-agents-should-work-in-this-repo)
3. [How things can be made even better](#3-how-things-can-be-made-even-better)
4. [Common pitfalls and troubleshooting](#4-common-pitfalls-and-troubleshooting)

---

## 1. Where is what

### 1.1 Top level

| Path                                       | What it is                                                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`                                | Product overview, quick start, deployment                                                                                                               |
| `AGENTS.md`                                | Short rule sheet for coding agents (may also contain a block appended by `next dev`, see pitfalls)                                                      |
| `HOWTO.md`                                 | This file                                                                                                                                               |
| `.env.example`                             | Every environment variable, with comments                                                                                                               |
| `src/lib/config/env.ts`                    | The only place `process.env` is read; zod validation via `@t3-oss/env-nextjs`                                                                           |
| `drizzle.config.ts`                        | Drizzle Kit config (schema in `src/lib/db/schema`, migrations in `src/lib/db/migrations`)                                                               |
| `vercel.json`                              | Hourly cron for `/api/jobs/worker`, function durations, security headers and CSP                                                                        |
| `.github/workflows/ci.yml`                 | CI: `verify` (lint, typecheck, unit tests) on every PR; build and Playwright run only via `workflow_dispatch`                                           |
| `biome.json`                               | Lint and format rules (2-space indent, line width 100, double quotes)                                                                                   |
| `playwright.config.ts`, `vitest.config.ts` | Test runners                                                                                                                                            |
| `scripts/`                                 | `build-prod.js`, `db-seed.ts`, `seed-demo.ts`, `seed-kpi-data.ts`, `backfill-citations.ts`, `visual-check.mjs`, `design-tokens.py`, backup/pull helpers |
| `docs/design/`                             | `DESIGN-SYSTEM.md`, `tokens.json`, `tokens.css`, `tailwind-theme.css`, reference screenshots                                                            |
| `tests/e2e/`                               | Playwright specs (auth, onboarding, dashboard, monitor, competitors, models, invites)                                                                   |
| `src/proxy.ts`                             | Next.js 16 proxy (middleware): session cookie gate for `/app/*` and security headers                                                                    |

### 1.2 Routes (`src/app`)

**Marketing pages: `src/app/(marketing)/`** (shared layout with header and footer)

| Route                                                                      | Folder                 |
| -------------------------------------------------------------------------- | ---------------------- |
| `/` landing page (Live Question Bar hero)                                  | `(marketing)/page.tsx` |
| `/why-aeo`                                                                 | `(marketing)/why-aeo/` |
| `/managed` Seenlark Managed / On-Premise (`/pricing` redirects here)       | `(marketing)/managed/` |
| `/blog` and articles                                                       | `(marketing)/blog/`    |
| `/docs` setup, configuration, database, tenancy, AI, answers, production   | `(marketing)/docs/`    |
| `/legal/imprint`, `/legal/privacy`, `/legal/terms`, `/legal/subprocessors` | `(marketing)/legal/`   |

Other public routes: `src/app/auth/` (sign-in, sign-up, reset, accept-invite, mcp-consent), `src/app/(onboarding)/onboarding/`, `src/app/confirm/` (email confirmation links), `src/app/sitemap.ts`, `src/app/robots.ts`, OG/Twitter images. `src/app/dev/visual/` is a component gallery for design checks.

**Workspace app: `src/app/app/[orgSlug]/`**

| Sidebar label  | Route                            | Notes                                                                                              |
| -------------- | -------------------------------- | -------------------------------------------------------------------------------------------------- |
| Overview       | `/app/<org>`                     | Dashboard: headline insight, KPIs, share of voice, questions, changes, engine coverage, next steps |
| Questions      | `/monitor`, `/monitor/[queryId]` | Tracked questions and their runs                                                                   |
| Competitors    | `/competitors`                   | Tracked brands, share of voice                                                                     |
| Sources        | `/citations`                     | Cited websites and pages                                                                           |
| Next steps     | `/action-plans`                  | Recommendations                                                                                    |
| Trends         | `/visibility`                    | Visibility over time                                                                               |
| AI engines     | `/models`                        | Per-engine performance                                                                             |
| Activity       | `/activity`                      | Event stream                                                                                       |
| Ask AI         | `/chat`, `/chat/[threadId]`      | Built-in chat, off unless `NEXT_PUBLIC_ENABLE_ASK_AI=true`                                         |
| MCP            | `/mcp`                           | MCP endpoint and client setup                                                                      |
| Notifications  | `/notifications`                 | In-app notifications                                                                               |
| Workspace      | `/settings/general`              | Includes the workspace **Scan schedule**                                                           |
| Team           | `/settings/members`              | Members, roles, invites                                                                            |
| Change log     | `/settings/audit`                | Audit events                                                                                       |
| Connected apps | `/settings/agents`               | Authorized MCP clients                                                                             |
| AI accounts    | `/settings/ai-models`            | BYOK keys and enabled models                                                                       |
| (account)      | `/settings/account`              | Personal account                                                                                   |
| Notes          | `/notes`                         | Example feature from the starter template                                                          |

`/app` (`src/app/app/page.tsx`) redirects to the user's workspace. Sidebar definition: `src/shared/components/app-shell/sidebar-nav.tsx`.

**Platform admin: `src/app/admin/`**

- `page.tsx`: unified Platform dashboard, `?tab=overview|directory|jobs`. It calls `getAdminActor()` itself before any DB query; the layout check alone is not enough.
- `_components/`: `platform-shell.tsx`, `platform-nav.tsx` (sidebar), `directory-client.tsx`, `jobs-actions.tsx` (retry), `refresh-button.tsx`.
- `_lib/`: `stats.ts`, `tabs.ts`.
- `directory/page.tsx` and `jobs/page.tsx`: redirects to the matching tab.
- Admins are the emails in `ADMIN_EMAILS`; empty means `/admin` returns 404. Gate logic: `src/lib/auth/admin.ts`.

**API and MCP: `src/app/api/`**

| Route                                                                              | Purpose                                                                     |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `/api/[transport]`                                                                 | MCP server (`/api/mcp`), read-only tools from `src/features/mcp/catalog.ts` |
| `/api/auth/[...all]`                                                               | Better Auth endpoints, including MCP OAuth                                  |
| `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource` | OAuth discovery for MCP clients                                             |
| `/api/orgs/[orgSlug]/export?dataset=`                                              | CSV export: `brands`, `sources`, `topics`, `mentions`, `answers`            |
| `/api/orgs/[orgSlug]/export/archive`                                               | Full export archive                                                         |
| `/api/orgs/[orgSlug]/chat`                                                         | Built-in Ask AI chat (503 when disabled)                                    |
| `/api/jobs/worker`                                                                 | Cron worker: enqueues due scans, runs queued jobs; requires `CRON_SECRET`   |
| `/api/health`                                                                      | Health check (`?db=1` checks the database)                                  |
| `/api/uploads/presign`                                                             | R2 upload presigning (optional storage)                                     |

### 1.3 Feature modules (`src/features`)

| Module           | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aeo/`           | The product core. `actions.ts` (server actions), `queries.ts` and `report-queries.ts` (org-scoped reads), `monitor-core.ts`, `persist-run.ts`, `jobs.ts` (handler `aeo.visibility-run`), `scan-schedule.ts` (workspace default cadence in `organization.metadata`), `visibility-alerts.ts`, `coverage-receipt.ts`, `lib/` (cadences and labels in `constants.ts`, mention detection, citation URLs, answer diffing, CSV, engine names, source mix), `components/` (dashboard widgets, reports, monitor panel, query edit dialog, sample-data banner, getting-started checklist) |
| `mcp/`           | MCP tool catalog and UI components                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `settings/`      | Settings components: workspace form, **scan-schedule-form**, members, audit log, connected agents, danger zones, data export                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `onboarding/`    | Onboarding flow and starter questions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `notifications/` | Notification UI                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `tour/`          | Welcome tour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `chat/`          | Built-in Ask AI chat and evals                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `demo/`          | Public demo behavior, nightly reset job (`demo.reset`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `example-notes/` | Starter-template example                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

Rules: features import from `lib/*` and `shared/*`, never from another feature. Data access goes through the feature's `queries.ts`, takes `ctx: AppContext`, uses `getOrgDb(ctx)` and filters by `ctx.org.id`. See `src/features/README.md`.

### 1.4 Shared components and design tokens (`src/shared`, `src/app/globals.css`)

| Folder                                                                           | Contents                                                                                                              |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `shared/components/ui/`                                                          | shadcn/ui primitives (button, card, badge, dialog, ...)                                                               |
| `shared/components/app-shell/`                                                   | Sidebar nav, org switcher, user menu, page header, section heading                                                    |
| `shared/components/growth/`                                                      | Friendly growth marketing pieces: header, logo, Reveal, hero question check, previews, delta, chance dots, sparklines |
| `shared/components/data-display/`                                                | KPI card, data table, empty state                                                                                     |
| `shared/components/charts/`, `forms/`, `feedback/`, `settings-ui/`, `marketing/` | Charts, form helpers, feedback, settings layout, marketing blocks                                                     |
| `shared/components/theme/`                                                       | `theme-provider.tsx`: default theme is **light** (`defaultTheme="light"`), toggle still offers dark                   |
| `src/app/globals.css`                                                            | Tailwind v4 theme and CSS variables                                                                                   |

Design source of truth: `docs/design/DESIGN-SYSTEM.md` and `docs/design/tokens.json`.

### 1.5 Infrastructure (`src/lib`)

| Folder                                                                          | Contents                                                                                                                                                                    |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db/`                                                                           | `client.ts` (libSQL client; production rejects `file:` URLs), `schema/` (`aeo.ts`, `auth.ts`, `audit.ts`, `notifications.ts`, `platform.ts`, `chat.ts`, ...), `migrations/` |
| `tenancy/`                                                                      | `getAppContext`, `can()` permissions, members, and `getOrgDb(ctx)`, the isolation seam                                                                                      |
| `auth/`                                                                         | Better Auth config, admin gate, onboarding gate, slugs, OAuth grants                                                                                                        |
| `ai/`                                                                           | Model registry, prompts, usage accounting, batch helpers, evals                                                                                                             |
| `jobs/`                                                                         | Queue, runner, handler registry (`handlers/index.ts`); features register handlers from their own `jobs.ts`                                                                  |
| `lifecycle/`                                                                    | User/org deletion and export jobs                                                                                                                                           |
| `showcase/`                                                                     | Env-driven showcase limits (`limits.ts`, `enforce.ts`)                                                                                                                      |
| `rate-limit/`                                                                   | Upstash limiter                                                                                                                                                             |
| `security/`                                                                     | `encrypt.ts`: AES-256-GCM for stored provider keys                                                                                                                          |
| `email/`, `notifications/`, `storage/`, `legal/`, `confirm-actions/`, `config/` | Resend + templates, notifications, R2, legal operator details, confirmation links, env and shared links (`links.ts`, `site.ts`)                                             |

**Database and tenancy pattern.** Control-plane tables (users, sessions, organizations, members, invitations, jobs) and org-scoped feature tables (`aeo_*`, notifications, chat, notes) currently live in one libSQL database. `getOrgDb(ctx)` returns the shared client in v1 and adds no row-level scoping, so the `eq(table.orgId, ctx.org.id)` filter in every feature query **is** the tenant boundary. The seam exists so dedicated per-organization databases can later be resolved from the control plane without changing feature code. `feature-org-scoping.test.ts` fails feature query files that do not reference `ctx.org.id`.

### 1.6 Jobs and scheduler

- Queue and runner: `src/lib/jobs/`. Job types include `aeo.visibility-run`, `demo.reset`, `note.summarize`, `user.hard-delete`, `org.hard-delete`, `org.export`, `noop`.
- The hourly cron calls `/api/jobs/worker`, which enqueues visibility runs for questions whose cadence is due, enqueues the demo reset when applicable, and processes the queue.
- Cadences (`AEO_CADENCES`): `manual`, `hourly`, `daily`, `every_3_days`, `weekly`, `monthly`. Labels live in `CADENCE_LABELS`; weekly is shown as "Every week (recommended)".
- Workspace default cadence: `src/features/aeo/scan-schedule.ts`, stored under `defaultScanCadence` in `organization.metadata` (no migration).

### 1.7 Tests

- Unit tests are colocated: `*.test.ts` / `*.test.tsx` next to the code (about 60 files), run with Vitest.
- End-to-end: `tests/e2e/*.spec.ts`, run with Playwright (manual CI job).

---

## 2. How AI agents should work in this repo

### 2.1 Workflow

1. **Start from fresh `main`:** `git fetch origin main` and branch off `origin/main` (`feat/...`, `fix/...`, `docs/...`). If another task is using the main checkout, use a separate `git worktree`.
2. **Never push directly to `main`.** Open a pull request against `main` and let the owner decide when to merge.
3. **Keep commits SSH-signed** with the repository's configured signing key, authored as the repository owner.
4. **Verify before opening the PR:**

   ```bash
   pnpm exec biome check .
   SKIP_ENV_VALIDATION=1 pnpm typecheck
   SKIP_ENV_VALIDATION=1 pnpm exec vitest run
   SKIP_ENV_VALIDATION=1 BETTER_AUTH_SECRET=test-secret-for-build-only-32-chars-min pnpm next build --webpack
   ```

5. **Push the branch, open the PR**, wait for CI `verify` and the Vercel preview, and include screenshots for UI changes.
6. **Database safety:** never run migrations or writes against production or remote databases unless explicitly asked. Prefer changes that need no migration (for example a key in `organization.metadata`) when they fit.

### 2.2 Standing UI and architecture rules

- **Design system:** Friendly growth. Coral `#F2545B` for the primary CTA, violet `#5B4FE0` for secondary highlights, green (`--good`) for positive signals, Plus Jakarta Sans, radii 12–18px.
- **Light mode is the default** for first-time visitors.
- **Text size:** at least 13px for visible text.
- **Header navigation** (desktop and mobile menu) links only to full pages, never to `#` anchors. Section anchors belong only in an in-page sub-nav.
- **Every long list gets pagination and filtering**, always (users, workspaces, jobs, queries, logs, and similar). Do it server-side with URL search params where the list can grow.
- **Wrap, never clip:** text wraps to the next line rather than overlapping, being clipped or truncated. Tables wrap instead of scrolling horizontally.
- **No layout jumps** during animations; respect `prefers-reduced-motion`.
- **Server-side auth checks** in every page and server action, not only in `layout.tsx`. Admin actions re-check `getAdminActor()`.
- **Tenant isolation:** every org-scoped query filters by `ctx.org.id`.
- **BYOK:** never route customer scans through a platform key by default; never log or return stored API keys.
- **Open-core boundary:** no Stripe, paywalls, plan gating or license checks in this repo.
- **Showcase limits** stay behind `SHOWCASE_LIMITS_ENABLED` (off by default).
- **MCP fair usage and demo caps** (showcase only): 4 questions per 7 days per account and per hashed IP, then a 7-day block; site-wide daily caps of 60 MCP calls and 20 new connections; 3 connection attempts per IP per day. Code: `src/lib/showcase/limits.ts` (config), `enforce.ts` (checks), `fair-usage-store.ts` (atomic Upstash Lua counter, memory fallback in dev), `src/proxy.ts` (OAuth connection caps), `src/app/api/[transport]/route.ts` (tool gates). A new MCP tool that reads workspace data must go through `orgContextFor` and be marked `countsAsQuestion: true` in `src/features/mcp/catalog.ts` (a test enforces it). Never log raw IPs; use `hashClientIp`.
- **Fictional data only** in previews, screenshots and tests: the Northwind Analytics workspace and similar invented brands. Never commit real customer data or secrets.
- **CTA labels:** signed-out showcase CTAs say "Open live showcase"; "Open dashboard" is only for signed-in users.
- **Metadata:** public pages export `metadata` with a canonical path and `pageSocial({ title, description, path })`; add new public pages to `src/app/sitemap.ts`.

### 2.3 Visual QA recipe

1. Run the app locally against a local SQLite copy with fictional data (`TURSO_DATABASE_URL=file:./local.db`). Use `next dev`, or `next start` only with a remote-style database, because production mode rejects `file:` URLs.
2. Sign in with a local test account and capture with Playwright at **1440×900, 1280×800 and 390×844**, in **light and dark** mode (set `localStorage.theme`).
3. Check: no horizontal overflow (`scrollWidth <= clientWidth`), no text below 13px, no overlap or clipping, no dev overlay in screenshots (hide `nextjs-portal` if needed), interactive states (hover, open menus, dialogs), and no height jump during animations.
4. Compare before/after screenshots and describe any differences honestly in the PR.

### 2.4 Working with several AI agents: apsolut-agents

For larger batches of work, [**apsolut/apsolut-agents**](https://github.com/apsolut/apsolut-agents) (MIT) is a drop-in folder of markdown and small shell scripts that lets coding CLIs you already use (Claude Code, Codex, Grok, Antigravity) work on one repository together, unattended overnight or side by side during the day.

How it complements this repo:

- Write task cards that point to the rules here, for example "follow HOWTO.md section 2.2 and AGENTS.md".
- Each card runs in its own git worktree, which matches the "don't disturb another task's checkout" practice.
- Set its `green_cmd` to this repo's verification loop (Biome, typecheck, Vitest), and give each card a `check:` command that fails before the change and passes after.
- A different model verifies each change before it counts, and nothing lands on `main` until you merge it, which matches the "PRs only, never push to main" rule.

It is marked early-stage by its authors; start with one supervised card (`--once`). If you pay per API call, switch on its spend cap first.

---

## 3. How things can be made even better

Concrete ideas grounded in the current codebase. None of these are committed plans.

### Product

- **Citation URL diffing over time.** `src/features/aeo/lib/citation-urls.ts` and `answer-diff.ts` already normalize URLs and compare answers. Surface "sources gained / lost since last check" per question and per engine on Sources and Activity.
- **Prompt-pack templates by industry.** Onboarding creates starter questions; offer curated packs (SaaS, e-commerce, local services, B2B tools) so new workspaces start with realistic buyer questions.
- **Multi-brand comparison inside one workspace.** Competitors are tracked brands today; allow marking several "owned" brands (for agencies or product lines) and comparing them side by side.
- **Digest alerts.** Visibility alerts exist (`visibility-alerts.ts`) and notifications are in-app. Add an optional weekly email digest, and later webhook or Slack delivery, reusing the scan schedule cadence.
- **Shareable reports.** A read-only report link or PDF export built from the CSV export datasets for sharing results with stakeholders.
- **Answer evidence view.** Show the exact sentence where a brand was mentioned (mention context exists in `lib/mention-context.ts`) next to each engine answer.

### MCP

- **More read tools:** per-question history, competitor share of voice over time, next steps, and visibility alerts.
- **Careful write tools** (for example "add question") behind an explicit write scope and consent screen; today the MCP server is deliberately read-only.
- **Diagnostics tool** that reports whether AI accounts are connected, last run status and failed jobs, so an assistant can explain gaps.

### Cost and reliability

- **OpenRouter cost-budget guardrails:** record estimated token cost per run (usage events exist) and let a workspace set a monthly budget that pauses scheduled scans when reached.
- **Job observability:** surface job duration, retry counts and failure reasons in Platform → Background jobs, with alerts for jobs stuck in `dead`.
- **Scheduler robustness:** document and test behavior when the hourly cron is delayed, and make sure `every_3_days` and weekly runs are idempotent.

### Engineering

- **Run Playwright e2e in CI on every PR** (today build and e2e are manual `workflow_dispatch` jobs), at least a smoke subset.
- **Pagination and filtering audit:** check every list in the workspace app (questions, sources, activity, change log, notifications, team) against the standing rule.
- **Per-organization databases:** finish the `getOrgDb(ctx)` seam for dedicated tenant databases if scale or isolation requires it.
- **Accessibility pass:** keyboard navigation for dialogs and menus, focus states, and contrast checks in dark mode.
- **Performance:** measure Overview dashboard queries on large histories and cache or pre-aggregate expensive report queries.

### Documentation

- Keep README, HOWTO and AGENTS in sync when routes or env vars change.
- Add architecture diagrams for the run pipeline (question → engines → mentions/citations → reports).

---

## 4. Common pitfalls and troubleshooting

| Symptom                                                     | Cause and fix                                                                                                                                                                                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Typecheck, tests or build fail on missing env secrets       | Set `SKIP_ENV_VALIDATION=1` for local checks; it skips validation in `src/lib/config/env.ts`.                                                                                                                                              |
| `next build` fails on `BETTER_AUTH_SECRET`                  | Build with `SKIP_ENV_VALIDATION=1 BETTER_AUTH_SECRET=test-secret-for-build-only-32-chars-min pnpm next build --webpack`.                                                                                                                   |
| `Production cannot use file: local.db`                      | `next start` runs in production mode, which rejects local SQLite files. Use `pnpm dev` locally, or a `libsql://` database.                                                                                                                 |
| Rate-limited actions return 500 in production               | Upstash variables are missing; the limiter fails closed. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (also on Preview deployments).                                                                                        |
| Biome reports formatting errors                             | Line width is 100, indent 2 spaces, double quotes. Run `pnpm exec biome check --write .` and review the diff. `scripts/` and migrations are ignored by Biome.                                                                              |
| `AGENTS.md` gets uncommitted changes after `next dev`       | Recent Next.js versions append a managed "agent rules" block to `AGENTS.md`. Check `git diff AGENTS.md` before committing and don't include it unintentionally.                                                                            |
| Migrations                                                  | `pnpm db:generate` after schema changes; `pnpm db:migrate` applies them to the database in `TURSO_DATABASE_URL`. Local files are fine; never migrate a remote or production database unless asked. Check consistency with `pnpm db:check`. |
| Turbopack error "Symlink [project]/node_modules is invalid" | Don't symlink `node_modules` from another checkout into a worktree; run `pnpm install` inside the worktree instead.                                                                                                                        |
| `/admin` returns 404                                        | Your email is not in `ADMIN_EMAILS`, or the variable is empty.                                                                                                                                                                             |
| Answers are labeled "simulated"                             | No AI account is connected for the workspace and no platform key applies. Add keys under Settings → AI accounts.                                                                                                                           |
| Emails never arrive locally                                 | Without `RESEND_API_KEY`, emails are printed to the server console.                                                                                                                                                                        |
| Port 5173 busy                                              | Start on another port: `pnpm exec next dev -p 5180`, and update `BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL`.                                                                                                                                 |

---

Created by Aleksandar Perisic ([apsolut](https://github.com/apsolut)) · [gledach.de](https://gledach.de)
