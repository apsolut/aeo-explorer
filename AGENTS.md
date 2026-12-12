# AGENTS.md — AEO Explorer

Practical guide for AI coding agents (Codex, Claude Code, Cursor, and others) working in this repo.

## What this is

AEO Explorer is a free, MIT-licensed, open-source **AI visibility (AEO) tracker**. It asks buyer-style
questions to AI engines (via your own keys), records whether and how they mention your brand versus
competitors, which sources they cite, and what changed over time.

- **Live showcase:** the public site is a live showcase of the product. Visitors sign up and explore
  real, capped checks in a showcase workspace.
- **BYOK:** every workspace brings its own AI keys: direct provider keys or one OpenRouter key that
  covers every model. There is no markup on AI usage.
- **MCP:** a read-only MCP server (`/api/mcp`, OAuth via Better Auth) lets Claude, Codex, Cursor and
  other MCP clients read a workspace's results. Agents can look, never trigger runs or write.

## Tech stack

| Area          | Choice                                         |
| ------------- | ---------------------------------------------- |
| Framework     | Next.js 16 (App Router), React 19, TypeScript  |
| Database      | Drizzle ORM + libSQL / Turso                   |
| Auth          | Better Auth (incl. MCP OAuth plugin)           |
| Styling       | Tailwind CSS v4, Friendly growth design system |
| Lint / format | Biome 2.6.10                                   |
| Tests         | Vitest (unit), Playwright (e2e)                |
| Hosting       | Vercel (hourly cron hits `/api/jobs/worker`)   |

## Commands

```bash
pnpm install
pnpm dev                                   # http://localhost:5173
pnpm lint                                  # biome check .
SKIP_ENV_VALIDATION=1 pnpm typecheck
SKIP_ENV_VALIDATION=1 pnpm exec vitest run
SKIP_ENV_VALIDATION=1 BETTER_AUTH_SECRET=test-secret-for-build-only-32-chars-min pnpm next build --webpack
pnpm db:migrate                            # drizzle-kit migrate (local DB only unless told otherwise)
pnpm db:generate                           # drizzle-kit generate after schema changes
pnpm test:e2e                              # playwright test
```

Before opening a PR, run lint, typecheck, vitest and the webpack build. CI runs a `verify` job
(lint + typecheck + unit tests) on every PR.

## Repo layout

```
src/app/(marketing)/        Public pages: landing, why-aeo, managed, blog, docs, legal (+ layout with footer)
src/app/app/[orgSlug]/      Signed-in workspace dashboard (overview, monitor, visibility, settings, mcp, ...)
src/app/admin/              Unified Platform dashboard (?tab=overview|directory|jobs); /admin/directory and /admin/jobs redirect
src/app/api/[transport]/    MCP server endpoint
src/app/api/orgs/[orgSlug]/ Org APIs incl. CSV export (datasets: brands, sources, mentions, answers)
src/app/api/jobs/worker/    Scheduled scan worker (Vercel cron, hourly)
src/app/sitemap.ts          Sitemap (add new public pages here)
src/features/aeo/           AEO domain: actions, queries, jobs, components, lib/constants (cadences)
src/features/mcp/           MCP feature code
src/lib/ai/                 Model registry and providers (direct + OpenRouter)
src/lib/db/                 Drizzle client, schema/, migrations/
src/lib/showcase/           Env-driven showcase limits (off by default)
src/lib/config/links.ts     Shared public links and CTA labels
src/lib/config/site.ts      pageSocial() / articleSocial() metadata helpers
src/shared/components/      UI kit, growth/ (marketing header, Reveal, previews)
docs/design/DESIGN-SYSTEM.md  Design source of truth (tokens in docs/design/tokens.json)
```

## Engineering rules

- **Feature boundaries:** `src/features/*` may import from `lib/*` and `shared/*`, never from another
  feature. Never import the raw db client in features; go through the feature's `queries.ts` with
  `ctx: AppContext` and filter by `ctx.org.id`.
- **BYOK + OpenRouter:** never route customer scans through a platform key by default, and never log or
  return stored API keys to the browser.
- **MIT open-core boundaries:** no Stripe, paywalls, plan gating or license checks in this repo.
  Managed / on-premise offerings live outside it (see `/managed`).
- **Showcase limits** are env-driven (`SHOWCASE_LIMITS_ENABLED`, off by default) so self-hosters are
  unlimited. Keep new limits behind the same flag. MCP fair usage (4 questions per 7 days per account
  and hashed IP) and the site-wide daily MCP caps live in `src/lib/showcase/` and `src/proxy.ts`;
  see HOWTO.md.
- **Schedules:** query cadences are `manual`, `hourly`, `daily`, `weekly`, `monthly`
  (`AEO_CADENCES` in `src/features/aeo/lib/constants.ts`). Recommended cadence: not every day,
  minimum every 3 days, weekly is best.
- **Database safety:** never run migrations or writes against production or remote databases unless
  explicitly asked.
- **Git:** work on feature branches and open PRs against `main`; never push to `main` directly.

## Design and UX rules

- **Header navigation** (desktop and mobile menu) contains only links to full pages, never `#` anchor
  links. Section anchors belong only in an in-page sub-nav.
- **Wrap, never clip:** functional, usable UX beats polish. Text wraps to the next line rather than
  overlapping, clipping or truncating. Tables wrap instead of scrolling horizontally.
- **Text size:** at least 13px for visible text.
- **Long lists:** every list that can grow long (users, workspaces, jobs, queries, logs, …) always has pagination and filtering. Keep page and filters in the URL, reset to page 1 when filters change, and clamp out-of-range pages (e.g. after a delete) to the last valid page.
- **Friendly growth palette:** coral `#F2545B` for the primary CTA, violet `#5B4FE0` for secondary
  highlights, green (`--good`) for positive signals. Plus Jakarta Sans, radii 12–18px.
- **Responsive:** check 1440, 1024, 768 and 390 widths. Respect `prefers-reduced-motion`.
- **CTA labels:** signed-out showcase CTAs say "Open live showcase" (`LIVE_PREVIEW_HREF`);
  "Open dashboard" is only for signed-in users.
- **Metadata:** public pages export `metadata` with a canonical path and `pageSocial({ title,
  description, path })`.
