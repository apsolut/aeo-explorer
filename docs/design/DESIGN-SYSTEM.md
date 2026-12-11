# Friendly growth: AEO Explorer design system

Version 1.0.0. This is the source of truth for how AEO Explorer looks, moves and talks. Tokens live in
[`tokens.json`](./tokens.json) (hex); [`scripts/design-tokens.py`](../../scripts/design-tokens.py) turns
them into oklch and writes them into `src/app/globals.css` and [`tokens.css`](./tokens.css). A portable
Tailwind v4 theme is in [`tailwind-theme.css`](./tailwind-theme.css).

Measured values come from the running app (headless Chromium, computed styles) and from the source.
Anything marked _(inferred)_ is a design intention that has not been measured.

> Originality note: the direction took inspiration from friendly growth-analytics products, but every
> token, component, illustration and line of copy here is original. Do not copy another company's logo,
> illustrations, layouts or wording one-to-one; very close copies can raise copyright or trade-dress issues.

---

## 1. Concept

**One line:** AEO Explorer tells a marketer, in plain words, whether AI assistants recommend their
company, and what to do next to be recommended more.

**Feel:** friendly, optimistic, a growth tool rather than a monitoring console. Bright cool-white
surfaces, generous rounded cards, one warm colour (coral) that always means _you_ or _do this_, one cool
colour (violet) for everything else that matters, and calm greys for the rest.

**Three rules that decide every screen**

1. **Coral means you or an action.** The user's own brand, their own line in a chart, the "You" badge,
   the primary button, the current nav item. Nothing else is ever coral. Competitors are violet or the
   categorical palette.
2. **Answer first, detail second.** Every app page opens with the one sentence that matters (the
   headline insight) before any chart. KPI rows stop at four cards.
3. **Plain business words.** "Questions", "Sources", "Next steps", "AI engines", "Share of voice".
   Never "prompts", "citations", "BYOK", "model ids", "runs" in headings or navigation.

**Not this:** no warm paper, no cobalt, no terminal green, no dark-by-default dashboards, no
glassmorphism, no ellipsis truncation, no text under 13px in the app.

**Signature elements**

| Element                           | Where                                 | Why                                                                          |
| --------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------- |
| Coral→violet mesh with soft grain | Auth art panel, landing hero backdrop | The one expressive surface; everything else is calm                          |
| Chance-to-win dots                | Questions table, previews             | A friendly 1–5 scale instead of a raw percentage                             |
| Intent pills                      | Next to each buyer question           | Shows _why_ someone asks: Comparison, Research, Buying, Alternatives, How-to |
| Sparklines                        | Questions, KPI cards                  | Direction at a glance, no axes                                               |
| Next-steps card                   | Overview, Next steps page             | The product ends in an action, not a chart                                   |
| Pill tabs                         | Date ranges, filters                  | Soft track with a white thumb                                                |

---

## 2. Colour

### 2.1 Core and semantic tokens

All pairs below are measured WCAG 2.1 contrast ratios (`theme-contrast.test.ts` enforces the text pairs
at build time).

| Token                                | Light     | Dark      |
| ------------------------------------ | --------- | --------- |
| `--background`                       | `#F7F7FB` | `#121126` |
| `--foreground`                       | `#1D1B33` | `#F2F1FA` |
| `--card`                             | `#FFFFFF` | `#1B1A33` |
| `--card-foreground`                  | `#1D1B33` | `#F2F1FA` |
| `--popover`                          | `#FFFFFF` | `#201F3B` |
| `--popover-foreground`               | `#1D1B33` | `#F2F1FA` |
| `--primary`                          | `#D7354A` | `#F2545B` |
| `--primary-foreground`               | `#FFFFFF` | `#1D1B33` |
| `--secondary`                        | `#EFEEF6` | `#26244A` |
| `--secondary-foreground`             | `#1D1B33` | `#F2F1FA` |
| `--muted`                            | `#F0EFF6` | `#24223F` |
| `--muted-foreground`                 | `#5E5C78` | `#A9A7C4` |
| `--accent`                           | `#F3F1FF` | `#2A2752` |
| `--accent-foreground`                | `#3F35B8` | `#D9D5FF` |
| `--destructive`                      | `#C8283B` | `#E0505E` |
| `--destructive-foreground`           | `#FFFFFF` | `#14132A` |
| `--success`                          | `#0E7C5A` | `#3DC48F` |
| `--warning`                          | `#A65A00` | `#E0A33A` |
| `--border`                           | `#D9D8E6` | `#3A3863` |
| `--input`                            | `#D2D1E0` | `#403E6B` |
| `--ring`                             | `#5B4FE0` | `#8F86F2` |
| `--coral`                            | `#F2545B` | `#F57A80` |
| `--coral-soft`                       | `#FFE8E6` | `#3A1E2C` |
| `--violet`                           | `#5B4FE0` | `#8F86F2` |
| `--violet-soft`                      | `#F3F1FF` | `#26244A` |
| `--good`                             | `#0E7C5A` | `#3DC48F` |
| `--good-soft`                        | `#E3F4EC` | `#173A30` |
| `--bad`                              | `#A65A00` | `#E0A33A` |
| `--bad-soft`                         | `#FCF0DF` | `#3A2C15` |
| `--sidebar`                          | `#FFFFFF` | `#15142C` |
| `--sidebar-foreground`               | `#1D1B33` | `#F2F1FA` |
| `--sidebar-primary`                  | `#D7354A` | `#F2545B` |
| `--sidebar-primary-foreground`       | `#FFFFFF` | `#1D1B33` |
| `--sidebar-accent`                   | `#FFE8E6` | `#2A2346` |
| `--sidebar-accent-foreground`        | `#1D1B33` | `#F2F1FA` |
| `--sidebar-border`                   | `#E7E6F0` | `#2E2C52` |
| `--sidebar-ring`                     | `#5B4FE0` | `#8F86F2` |
| `--chart-1`                          | `#D7354A` | `#F57A80` |
| `--chart-2`                          | `#5B4FE0` | `#8F86F2` |
| `--chart-3`                          | `#00838F` | `#3FB6C2` |
| `--chart-4`                          | `#C27C00` | `#E0A33A` |
| `--chart-5`                          | `#4A5068` | `#7A8099` |
| `--cat-1`                            | `#5B4FE0` | `#8F86F2` |
| `--cat-2`                            | `#00838F` | `#3FB6C2` |
| `--cat-3`                            | `#C27C00` | `#E0A33A` |
| `--cat-4`                            | `#1F5F99` | `#4F86D6` |
| `--cat-5`                            | `#B5528F` | `#D985BD` |
| `--cat-6`                            | `#4A5068` | `#7A8099` |
| `--cat-7`                            | `#3292CC` | `#9BD3F5` |
| `--cat-8`                            | `#7A5230` | `#B07A55` |
| **Measured contrast (light / dark)** |

| Pair                           | Light | Dark  | Use                                                            |
| ------------------------------ | ----- | ----- | -------------------------------------------------------------- |
| foreground on background       | 15.64 | 16.53 | body text                                                      |
| foreground on card             | 16.71 | 15.08 | card text                                                      |
| muted-foreground on background | 6.00  | 7.95  | secondary text                                                 |
| muted-foreground on card       | 6.41  | 7.25  | captions in cards                                              |
| primary-foreground on primary  | 4.67  | 4.93  | primary buttons (AA for 14px semibold)                         |
| primary on card                | 4.67  | 4.99  | coral links and "You" text                                     |
| accent-foreground on accent    | 7.81  | 9.87  | violet chips                                                   |
| good on good-soft              | 4.55  | 5.63  | "up" delta chip                                                |
| bad on bad-soft                | 4.57  | 6.11  | "down" delta chip                                              |
| violet on card                 | 5.77  | 5.52  | violet text, bars                                              |
| coral on card                  | 3.39  | 6.42  | **non-text only in light mode** (bars, dots, logo, icon tiles) |
| border on card                 | 1.41  | 1.55  | hairlines (test requires ≥ 1.3)                                |

**Rules**

- `--coral` `#F2545B` is a _graphic_ colour in light mode (3.39:1). Coral text always uses `--primary`
  `#D7354A` (4.67:1).
- `--primary` is the coral action colour. Hover darkens it 12% with `color-mix(in oklab, var(--primary), black 12%)`.
- `--violet` `#5B4FE0` is the focus ring (`--ring`), the "others" bar colour, progress dots and the
  numbered step circles.
- Surfaces: page `--background` `#F7F7FB`, cards and sidebar `#FFFFFF`, quiet fills `--muted` `#F0EFF6`.
- Soft tints: `--coral-soft` `#FFE8E6` (your row, current nav item, "You" badge), `--violet-soft`
  `#F3F1FF` (competitor rows, icon tiles, info chips).
- `--destructive` `#C8283B` is only for destructive actions and errors (delete, failed). It is never used
  to mean "worse" in data.

### 2.2 Good and bad (data meaning)

| Meaning     | Colour                             | Soft                    | Icon    | Text              |
| ----------- | ---------------------------------- | ----------------------- | ------- | ----------------- |
| Good / up   | `--good` `#0E7C5A`                 | `--good-soft` `#E3F4EC` | ↗ arrow | "+6 pts"          |
| Bad / down  | `--bad` `#A65A00` (amber, not red) | `--bad-soft` `#FCF0DF`  | ↘ arrow | "−4 pts"          |
| No change   | `--muted-foreground`               | `--muted`               | —       | "No change"       |
| No baseline | `--muted-foreground`               | `--muted`               | —       | "No earlier data" |

Red never means best and never means worse. Direction is always carried by the arrow and the sign as
well as colour.

### 2.3 Chart and categorical palette (colour-blind safe)

| Slot          | Light      | Dark       | Role                                           |
| ------------- | ---------- | ---------- | ---------------------------------------------- |
| `--chart-1`   | `#D7354A`  | `#F57A80`  | **You** (the user's brand). Only coral series. |
| `--chart-2`   | `#5B4FE0`  | `#8F86F2`  | First comparison / "current period"            |
| `--chart-3`   | `#00838F`  | `#3FB6C2`  |                                                |
| `--chart-4`   | `#C27C00`  | `#E0A33A`  |                                                |
| `--chart-5`   | `#4A5068`  | `#7A8099`  | "previous period" / neutral                    |
| `--cat-1`     | `#5B4FE0`  | `#8F86F2`  | competitor 1                                   |
| `--cat-2`     | `#00838F`  | `#3FB6C2`  | competitor 2                                   |
| `--cat-3`     | `#C27C00`  | `#E0A33A`  | competitor 3                                   |
| `--cat-4`     | `#1F5F99`  | `#4F86D6`  | competitor 4                                   |
| `--cat-5`     | `#B5528F`  | `#D985BD`  | competitor 5                                   |
| `--cat-6`     | `#4A5068`  | `#7A8099`  | competitor 6                                   |
| `--cat-7`     | `#3292CC`  | `#9BD3F5`  | competitor 7                                   |
| `--cat-8`     | `#7A5230`  | `#B07A55`  | competitor 8                                   |
| `--cat-9..12` | repeat 1–4 | repeat 1–4 | overflow: rank 9+ also gets a direct label     |

Measured with Machado (2009) protanopia, deuteranopia and tritanopia matrices: the smallest CIE76 ΔE
between any two of the eight light colours is **8.9** under any of the three simulations (dark: **7.1**).
The palette it replaced had 2.3. Every categorical colour is ≥ 3:1 on `--background` and on `--card`.

Chart rules

- The user's series is always `--chart-1`/coral and drawn last (on top), 2.5px stroke; others 1.75px.
- Every line or bar carries a direct label or a legend with the brand name. Never colour alone.
- Period comparisons: current = violet `--violet`, previous = `--muted-foreground` at 35% opacity.
- Axis text 13px `--muted-foreground`; grid lines `--border` dashed 3 3; no chart borders.
- Tooltips: card surface, radius 12px, shadow-md, 13px text, tabular numbers.

---

## 3. Typography

**Families:** Plus Jakarta Sans (SIL OFL 1.1) via `next/font/google`, weights 400/500/600/700/800,
CSS variable `--font-jakarta` → `--font-sans`. JetBrains Mono (OFL) only for code and API keys.
No other fonts. `font-feature-settings` are left at defaults; numbers that line up use `tabular-nums`
(`.tabular`).

**Floor:** no text below 13px anywhere in the app. Tailwind `text-xs` is redefined to 13px / 18px.
Chart ticks are 13px. The automated check (§11) fails on any visible text node under 13px.

| Role            | Size / line height | Weight  | Tracking | Where                                          |
| --------------- | ------------------ | ------- | -------- | ---------------------------------------------- |
| caption         | 13 / 18            | 500     | 0        | timestamps, hints, table headers               |
| label           | 13 / 18            | 600–700 | 0        | eyebrows, KPI titles, pill text                |
| body-sm         | 14 / 20            | 400     | 0        | dense lists                                    |
| body (app base) | 14 / 22            | 400     | 0        | default app text                               |
| body-lg         | 16 / 26            | 400     | 0        | marketing paragraphs                           |
| lead            | 18 / 28            | 400     | 0        | hero subline                                   |
| h4              | 16 / 24            | 700     | 0        | card titles                                    |
| h3              | 20 / 28            | 700–800 | −0.01em  | section titles (marketing)                     |
| h2              | 24 / 32            | 800     | −0.015em | headline insight (sm+), marketing h2 on mobile |
| h1-app          | 28 / 36            | 800     | −0.02em  | app page title                                 |
| auth title      | 32 / 38            | 800     | −0.02em  | sign in / sign up                              |
| kpi             | 40 / 44            | 800     | −0.03em  | KPI values, tabular                            |
| display-md      | 44 / 50            | 800     | −0.03em  | marketing h2 (lg)                              |
| display         | 60 / 64            | 800     | −0.035em | landing hero (lg, `text-6xl`); 36/40 on mobile |

Wrapping: `overflow-wrap: break-word` on body and text elements; `.break-anywhere` for URLs and ids.
Headlines use `text-wrap: balance` where supported _(progressive)_. Nothing uses `truncate`,
`line-clamp` or `text-overflow: ellipsis`.

---

## 4. Space, radius, borders, shadows

**Base unit 4px.** Scale: 4, 8, 12, 16, 20, 24, 28, 32, 40, 48, 64, 80, 96, 128.

| Context                  | Value                                                                      |
| ------------------------ | -------------------------------------------------------------------------- |
| Card padding             | 20px (`p-5`), 28px for the headline insight on sm+                         |
| Card gap inside          | 20px (`gap-5`)                                                             |
| Grid gaps (app)          | 16px between cards, 24–32px between sections                               |
| Page padding (app)       | 16px mobile, 32px from sm; 24px / 32px vertical                            |
| Marketing section rhythm | 80px vertical mobile, 96px lg (`py-20 lg:py-24`); side padding 20px / 32px |
| Row height (lists)       | min 52px; 14px vertical padding                                            |

**Radius:** sm 8px (inputs inner, small chips), md 10px, lg 12px (popovers, tooltips, inputs), xl 18px
(cards, headline, KPI, tour popover), 2xl 24px (marketing panels, auth art cards), pill 999px (buttons,
badges, tabs, intent pills). Base `--radius: 0.75rem`.

**Borders:** 1px `--border` `#D9D8E6` everywhere (set in the base layer, so a bare `border` class never
falls back to `currentColor`). Inputs use `--input` `#D2D1E0`. Sidebar border `#E7E6F0`.

**Shadows (light):**

| Token | Value                                                              | Use                               |
| ----- | ------------------------------------------------------------------ | --------------------------------- |
| xs    | `0 1px 2px rgba(29,27,51,.05)`                                     | inputs, small chips               |
| sm    | `0 2px 10px rgba(29,27,51,.06)`                                    | cards (default)                   |
| md    | `0 1px 0 rgba(29,27,51,.04), 0 8px 24px -8px rgba(29,27,51,.12)`   | dropdowns, hovered cards          |
| lg    | `0 1px 0 rgba(29,27,51,.04), 0 24px 48px -16px rgba(29,27,51,.22)` | tour popover, auth floating cards |

Dark mode uses the same geometry with black at 2–3× opacity _(inferred from token file)_.

**Z-index layers:** content 0; sticky app header 30; marketing header 40; dropdowns/popovers 50 (Radix);
dialogs/drawer 50; welcome tour 60; toasts 100.

---

## 5. Layout system

### 5.1 Grid and breakpoints

| Name | Min width | Behaviour                                                  |
| ---- | --------- | ---------------------------------------------------------- |
| base | 0         | single column, 16px page padding, mobile drawer nav        |
| sm   | 640px     | two-up KPI grid, inline form rows                          |
| md   | 768px     | sidebar appears (256px), questions table shows all columns |
| lg   | 1024px    | auth split screen, 4-up KPI row, 2-up content grids        |
| xl   | 1280px    | app content caps at 1280px; marketing container 1200px     |

- App content: `max-w-[1280px]`, padding 16px (32px from sm).
- Marketing container: 1200px, padding 20px (32px from sm).
- Every grid in the app uses `grid-cols-1 [&>*]:min-w-0` on mobile so long words can never push a
  column wider than the screen (this fixed a 114px overflow at 390).
- Horizontal scroll is allowed only inside a table container (`relative overflow-x-auto`), never on the
  page. Scroll containers must be `relative` so `sr-only` children cannot escape (fixed a 15px overflow).

### 5.2 Marketing header and footer

- Height 64px, `--background` at 90% with `backdrop-blur-md`, bottom border, sticky, z-40.
- Nav links: pill 14px/600 `--muted-foreground`, padding 8×14; hover `--muted`; current page `--coral-soft`.
- Left: logo mark + wordmark. Nav: **Managed**, **How it works** (`/docs`), **Blog**: full pages only.
  Anchors (`#…`) are never allowed in the header; in-page jumps belong in an in-page sub-nav.
- Right: "Sign in" (ghost) and "Start free" (primary).
- Below md: a 44px menu button opens a full-width panel with the same links stacked (48px rows) plus
  both CTAs; it closes on route change and on Esc.
- Footer: `grid-cols-[2fr_1fr_1fr_1fr]` on lg (brand blurb + three link columns), 2 columns on sm, stacked on mobile.

### 5.3 App shell

```
┌────────────┬──────────────────────────────────────────────┐
│ Sidebar    │ Header 64px: [☰ <md] Org switcher ··· 🔔 ☀ ◉ │
│ 256px      ├──────────────────────────────────────────────┤
│ white      │ main (max 1280, padding 16/24/32)            │
│ sticky     │  PageHeader (h1 28/36 800 + actions)         │
│ h-dvh      │  Headline insight                            │
│            │  ≤ 4 KPI cards                               │
│ footer:    │  sections…                                   │
│ version ·  │                                              │
│ made by    │                                              │
└────────────┴──────────────────────────────────────────────┘
```

- Sidebar (md+): white, right border, inner column sticky `h-dvh`, scrolls on its own. Wordmark 64px row.
- Header: sticky z-30, `--background` 90% + blur, bottom border, min 64px and wraps rather than clipping. Below md the first item is the drawer button.
- Mobile drawer: Radix Dialog from the left, 86vw (max 320px), right corners 24px, full nav including
  Settings, closes on route change, focus trapped, Esc closes.

---

## 6. Components

Each entry: anatomy, measurements, states, responsive rules, and when to use it. Paths are relative to
`src/`.

### 6.1 Button (`shared/components/ui/button.tsx`)

- Shape: pill (`rounded-full`), semibold, centred text that **wraps** (no `whitespace-nowrap`), so a
  long label grows taller instead of clipping. Heights are minimums.
- Sizes: `xs` min 28px · `sm` min 32px, 13px text, 14px side padding · `default` min 36px, 14px text,
  16px side padding · `lg` min 44px, 16px text, 20px side padding · icon 36 / 28 / 32 / 44px squares.
- Variants:
  - `default` (primary): `--primary` fill, white text, shadow-xs; hover darkens 10% in oklch.
  - `outline`: card fill, 1px border; hover `--muted`.
  - `secondary`: `--secondary` fill.
  - `ghost`: transparent; hover `--muted`.
  - `destructive`: 10% destructive tint with destructive text (never a solid red block).
  - `link`: `--primary` text, underline on hover.
- States: focus-visible ring 3px `--ring` at 50%; active nudges 1px down; disabled 50% opacity, no
  pointer events.
- Rules: one primary button per view region. Primary = the action that moves the user forward ("Start
  free", "Add question", "See next steps"). Touch targets ≥ 44px on mobile marketing CTAs (`lg`).

### 6.2 Sidebar navigation (`shared/components/app-shell/sidebar-nav.tsx`)

- Groups with 13px/700 muted group labels: **Insights** (Overview, Questions, Competitors, Sources,
  Next steps, Trends, AI engines, Activity), **Tools** (Ask AI, Notifications), **Settings**
  (Workspace, Team, Change log, Connected apps, AI accounts), **Platform** (admins only; one entry opening the unified Platform dashboard at `/admin` with Overview, Directory and Background jobs views).
- Item: 40px min height, `rounded-xl` (18px), 12px side padding, 12px icon gap, 16px lucide icon at 1.75
  stroke, 14px/500 label at 80% foreground. Hover `--muted`. Current: `--sidebar-accent` (coral-soft) fill,
  700 weight, `aria-current="page"`.
- Every item links to a full page. Tour anchors: `data-tour="nav-overview|nav-questions|nav-competitors|nav-sources|nav-next-steps"`
  (mobile drawer copies use the prefix `m-`).

### 6.3 App header and mobile drawer

- Header (see §5.3). Contents left→right: drawer trigger (<md, `data-tour="mobile-menu"`), org switcher,
  spacer, notifications bell with count badge (coral, 13px), theme toggle, user menu (avatar 32px).
- User menu adds **Replay welcome tour** (opens `/app/<org>?tour=1`).
- Drawer: see §5.3. Trigger is an outline icon button, 44×44 on mobile.

### 6.4 Card (`shared/components/ui/card.tsx`)

- 18px radius, 1px border, shadow-sm, white. Padding 20px; vertical gap 20px.
- Title 16px/700; description 14px muted.
- Interactive cards (links) lift to shadow-md on hover with a 180ms transition.
- Never `overflow-hidden` on a card that holds text (auth cards set `overflow-visible`).

### 6.5 Badge and chip (`shared/components/ui/badge.tsx`)

- Pill, min height 24px, 10px side padding, 13px/600. No `overflow-hidden`, no nowrap.
- "You" badge: `--coral-soft` fill, `--primary` text. "Competitor": `--violet-soft` fill, violet text.
- Status chips use good/bad soft fills (§2.2).

### 6.6 Headline insight (`features/aeo/components/dashboard/headline-insight.tsx`)

- The first block on the overview, `data-tour="headline"`.
- Anatomy: 48px coral icon tile (16px radius, white trophy/target icon) · eyebrow "Headline · last N
  days" 13px/700 muted · one sentence 20px (24px sm+) / 800 · supporting line 14px muted · right
  column: Delta chip + primary button "See N next steps →".
- Surface: `.fg-headline`: white card with a soft coral→violet radial tint in the corners, 18px radius,
  padding 20px (28px sm+).
- Copy logic (`headlineFor()`): leader → "You are the most recommended brand in AI answers, with X% share
  of voice." Behind → "<Rival> is recommended more often than you." No data → "Run your first check to
  see where you stand." Supporting line names the best and worst engine.
- Mobile: stacks; actions wrap under the text.

### 6.7 KPI card (`shared/components/data-display/kpi-card.tsx`)

- Max **four** per row (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`).
- Anatomy: title 14px/600 muted · optional Delta top-right · value 40/44 800 tabular · optional
  sparkline 112×40 in coral (you) · hint 13px muted, plain sentence ("Share of all brand mentions: you
  and your competitors together.").
- Overview labels: _Mentioned in answers_, _Share of voice_, _Times you were named_, _Engines that
  recommend you_.

### 6.8 Delta (`shared/components/growth/delta.tsx`)

- Pill 24px, 13px/700, 14px arrow icon. Up: `--good-soft`/`--good` "↗ +3 pts". Down:
  `--bad-soft`/`--bad` "↘ −4 pts". Zero: muted "No change". Missing baseline: muted "No earlier data".
- Always include the sign and arrow. `chart-frame.tsx`'s `DeltaBadge` follows the same rule.

### 6.9 Chance-to-win dots and the questions table

**Dots** (`shared/components/growth/chance-dots.tsx`): five 8px circles, 4px gap. Filled = `--violet`,
empty = `--violet` at 20%. Always followed by the label (Very low, Low, Medium, High, Very high) in
13px/500 muted. `role="img"` with an `aria-label`. Mapping from "mentioned in %": ≥80 → 5, ≥60 → 4,
≥40 → 3, ≥20 → 2, else 1.

**Questions table** (`features/aeo/components/dashboard/query-leaderboard.tsx`, `QuestionsTable`):

- CSS grid, not `<table>`. md+: `minmax(0,1fr) 7rem 8.5rem 7rem` → Question · Mentioned in · Chance to
  win · Trend. Below md: `minmax(0,1fr) auto` → Question · Chance; the % moves under the question.
- Row: 16px vertical padding, bottom border, hover `--muted`/50. Question text 14px/600 wraps fully;
  under it: intent pill + "Checked 3 hours ago" 13px muted.
- Header row 13px/600 muted, bottom border.

### 6.10 Intent pill (`shared/components/growth/intent-pill.tsx`)

- 24px pill, 10px padding, 13px/600. `guessIntent()` classifies from the wording.
- Colours: Comparison violet-soft/violet · Research cat-2 tint with 25% darker text (≥ 4.5:1) ·
  Buying good-soft/good · Alternatives cat-4 tint/cat-4 · How-to muted.
- Purpose: tells the reader _why_ a buyer asks, so the next step makes sense.

### 6.11 Mini sparkline (`shared/components/growth/mini-sparkline.tsx`)

- Server-rendered SVG, default 96×28, 2px stroke, round caps, `currentColor` (coral for you, violet for
  others), optional 10% area fill. No axes, `aria-hidden`; the number next to it carries the meaning.

### 6.12 Pill tabs (`features/aeo/components/dashboard/range-tabs.tsx`)

- Track: `--muted` pill, 4px padding, wraps if needed. Tab: links (real URLs, `?days=`), 32px min
  height, 14px/600, 12px side padding. Selected: white thumb, shadow-xs, `aria-current="page"`.
- Used for date ranges (7 / 30 / 90 days) and simple filters.

### 6.13 Ranked bar list (competitors, `app/app/[orgSlug]/competitors/page.tsx`)

- Card with rows `2rem minmax(0,1fr) auto`: rank · name (+ "You" badge) · share % (14px/800) +
  mentions (13px muted).
- Each row has a tinted bar behind it, width = share relative to the leader: `--coral-soft` for you,
  `--violet-soft` for others, 10px radius, inset 4px. Bars never carry text colour meaning on their own.

### 6.14 Source list (`features/aeo/components/reports/source-list.tsx`)

- Ranked domains: rank · domain (breaks anywhere) + "Quoted by Perplexity, ChatGPT" + "Names you" chip ·
  share %. Violet tinted bar behind.
- **Empty state (`SourcesEmpty`)**: explains that most AI answers come from memory and only some engines
  share links (Perplexity most), then offers "Connect AI accounts" and "Run a check". Used whenever no
  source URLs exist, which is the normal case for many workspaces.

### 6.15 Auth art panel (`shared/components/growth/auth-art.tsx`)

- Background: `.fg-gradient` (coral `#F2545B` top-left → violet `#5B4FE0` bottom-right, two radial
  highlights) + `.fg-grain` (inline SVG feTurbulence noise at 7% opacity, `mix-blend-mode: soft-light`)
  - two blurred blobs (white 20%, violet 50%).
- Desktop (lg+): 56% column, full viewport height, padding 40px (56px xl). Top: "Demo data · Northwind
  Analytics" chip (dark 38% fill for contrast) and a 34px/800 white headline. Middle: 560×460 stage with
  three floating cards (290px share-of-voice card tilted −5°, 270px engine bars tilted 4°, 340px
  chance-to-win list tilted −2°), 24px radius, shadow-lg. Bottom: one outcome line, 14px/500, white 95%.
- Mobile (<lg): becomes a 96px band above the form: 40px white logo tile + one 18px/800 line.
- Motion: cards fade/rise in with a 60ms stagger, then float ±6px over 7s. All off under reduced motion.
- Data is fictional (Northwind) and labelled as such.

### 6.16 Welcome tour (`features/tour/welcome-tour.tsx`)

- Five steps: headline insight → Questions (nav) → Competitors (nav) → Sources (nav) → Next steps card.
- Desktop: 340px popover, 18px radius, shadow-lg, placed right / left / below / above the target
  wherever it fits, never covering it (verified at 1440, 1024 and 768). Spotlight: dimmed page
  (`rgba(18,17,38,.48)`) with a cut-out around the target and a 2px coral ring, 12px radius.
- Mobile (<768): bottom sheet (full width, 24px top radius); the target is scrolled into the free space
  above the sheet; nav steps point at the drawer button.
- Anatomy: "Step 2 of 5" coral-soft chip · "Skip tour" link · 18px/800 title · 14px body · progress dots
  (`<ol>`, 8px tall; current 24px wide coral, done 8px violet, upcoming 8px border grey; each has an
  sr-only "Step n" label) · Back (outline) / Next or Done (primary).
- Keyboard: focus moves into the dialog, Tab is trapped, ←/→ change step, Esc closes and counts as
  done. `role="dialog" aria-modal="true"` with labelled title and body.
- Persistence: first sign-in starts it automatically on the overview; finishing or skipping stores
  `user.tour_completed_at` (migration `0026_welcome_tour.sql`). Replay from the user menu. Automated
  browsers (`navigator.webdriver`) do not auto-start it, so e2e tests are not blocked.

### 6.17 Empty state (`shared/components/data-display/empty-state.tsx`)

- Card surface, centred, 48px violet-soft icon tile, 16px/700 title, 14px muted body (max 56ch),
  actions in a wrapping row (primary first).
- Copy explains _why_ it is empty and the one action that fills it.

### 6.18 Forms

- Inputs 44px high on auth, 36px in the app; 12px radius; `--input` border; focus ring violet.
- Labels 14px/600 above the field; help text 13px muted below; errors 13px `--destructive` with an icon.
- Field rows wrap: two columns from sm, one column on mobile.

### 6.19 Charts (`shared/components/charts/*`)

- Recharts inside `ChartFrame` (title, delta, optional sample-data chip). Heights: 288px trend lines,
  288px comparison bars (`h-72`).
- `ComparisonBars` takes a serialisable `xFormat` ("date" | "label") instead of a function prop (a
  function prop from a server page crashed the competitors page).
- Palette and rules: §2.3.

### 6.20 Next-steps card (`shared/components/data-display/weekly-action-plan-preview.tsx`)

- `data-tour="next-steps"`. Title "Next steps this week", subtitle "Ranked by how much they can move
  your numbers". Up to 3 items on the overview: 28px violet numbered circle, 14px/700 title, 13px muted
  why-line. First item gets a coral-soft highlight. Footer link "All next steps →".
- Next steps page: same items as full cards with an impact label (Biggest / High / Worth doing).

### 6.21 Growth preview (`shared/components/growth/growth-preview.tsx`)

- Marketing and auth illustration built from real components with fictional Northwind data:
  `ShareOfVoiceCard` (31%, +6 pts, coral sparkline), `EngineBarsCard` (Perplexity 81, ChatGPT 74,
  Gemini 58, Claude 52, Grok 31; violet bars), `ChanceCard` (three questions with intent + dots).

### 6.22 Logo (`shared/components/growth/logo.tsx`)

- Original mark: a coral speech bubble with a rising line and a violet dot (the "answer"). Wordmark
  "AEO Explorer" 16px/800. Minimum size 24px; clear space = half the mark.

---

## 7. Page structures

### 7.1 Landing (`/`)

1. Hero: eyebrow chip → H1 "Get recommended by AI, not just found by search." (60/64 lg) → lead →
   primary "Start free" + outline "Managed & On-Premise" (links to `/managed`) → small trust line. Right: Growth preview over the mesh.
2. Engines strip: "We ask the engines your buyers use:" ChatGPT · Perplexity · Gemini · Claude · Grok
   (text pills, no third-party logos).
3. Outcomes: "Everything you need to show up in AI answers." Four outcome cards.
4. "Pick the questions you can actually win." The questions table with fictional data.
5. "Set up in ten minutes. Useful by next week." Three numbered steps + an example result card.
6. "Run it yourself, or let Seenlark run it for you." Managed teaser card linking to `/managed`.

### 7.2 Managed & On-Premise (`/managed`)

There is no pricing page and no billing in the product: AEO Explorer is free and open source (MIT).
`/pricing` permanently redirects to `/managed`.

Header "Run it yourself for free, or let Seenlark run it for you." → two equal cards side by side
(`md:grid-cols-2`, stacked on mobile) → FAQ (3 honest questions) → closing CTA.

- Card 1, **AEO Explorer: Free & Open Source (MIT)**: violet "Self-hosted" badge, five check points,
  "Start free" (primary) + "View on GitHub" (outline).
- Card 2, **Seenlark: Managed Cloud or On-Premise**: coral border, 2px coral/30 ring, shadow-lg,
  "Turnkey" badge, "Visit Seenlark" (`https://seenlark.com`). Only this card is emphasised.
- Cards are 18px radius, padding 24/28px; buttons wrap; no text under 13px.
- Header nav label is "Managed" (full page, never an anchor); the landing secondary CTA is
  "Managed & On-Premise".

### 7.3 Overview (`/app/<org>`)

PageHeader (greeting, date, role, last checked; range tabs + Ask AI) → sample-data banner (only when
needed) → **Headline insight** → **4 KPI cards** → getting-started checklist (until done) → Share of voice
(trend + leaderboard) → Your buyer questions (top 6) → What changed → Coverage by AI engine → Your next
steps (next-steps card + "What the engines said").

### 7.4 Questions (`/monitor`)

PageHeader "Questions" + range tabs → Questions table (all) → "Manage questions" section (add, edit,
run, schedule) with id `manage-questions`.

### 7.5 Competitors (`/competitors`)

PageHeader → "Who AI recommends" ranked bar list → "Gaining or losing ground" comparison bars → "Companies
you track" manager (add form, list with Edit / This is us / Delete).

### 7.6 Auth (`/auth/sign-in`, `/auth/sign-up`, `/auth/reset`, `/auth/accept-invite`)

Split grid `minmax(0,44fr) minmax(0,56fr)` from lg: form column (wordmark top-left, 400px form column
centred, 32px/800 title, 44px inputs, full-width primary, footnote "Free plan available. No credit card
needed.") + art panel (§6.15). Below lg: art band on top, form below.

### 7.7 Sources (`/citations`)

PageHeader "Sources" + range tabs → "Websites the engines quote" (source list or `SourcesEmpty`) →
"Quotes that name a brand" (You / Competitor badge, engine, question, expandable quote).

### 7.8 Next steps (`/action-plans`)

PageHeader → ranked cards with impact labels; the first card highlighted; each card: what to do, why,
which questions it helps.

### 7.9 Other app pages

Trends (`/visibility`), AI engines (`/models`), Activity and Settings inherit tokens, type and
components; they were not restructured in this pass.

---

## 8. Motion

| Token   | Value                                                | Use                                |
| ------- | ---------------------------------------------------- | ---------------------------------- |
| fast    | 120ms `cubic-bezier(.2,0,0,1)`                       | hover colour, press                |
| base    | 180ms `cubic-bezier(.2,0,0,1)`                       | card lift, tab thumb, popover move |
| enter   | 420ms `cubic-bezier(.16,1,.3,1)` (`--ease-out-soft`) | entrances                          |
| stagger | 60ms × `--i`                                         | lists of entering cards            |
| float   | 7s ease-in-out infinite, ±6px + `--tilt` rotation    | auth art cards only                |

Keyframes in `globals.css`: `fg-rise` (opacity 0→1, translateY 12px→0), `fg-fade`, `fg-float`.
Classes: `.fg-rise` (uses `--i` for delay), `.fg-float` (uses `--tilt`).

- Nothing moves on its own in the app except the tour spotlight sliding between targets (200ms).
- Charts animate once on first paint (Recharts default 400ms) _(inferred acceptable)_.
- `prefers-reduced-motion: reduce`: `.fg-rise`, `.fg-float` and the tour transitions are switched off;
  elements render in their final position. Screenshots are taken with reduced motion on.
- No parallax, no scroll-jacking, no auto-playing video.

---

## 9. Copy rules

**Voice:** a helpful growth coach. Short sentences. Outcome first. Numbers with units. No hype words
("revolutionary", "unleash"), no developer jargon in the UI.

| Instead of                             | Write                                                              |
| -------------------------------------- | ------------------------------------------------------------------ |
| prompt, query, monitor prompt          | question, buyer question                                           |
| citation, cited URL                    | source, website the engines quote                                  |
| model, LLM, `gpt-5`, `claude-sonnet-4` | AI engine, ChatGPT, Claude (via `engineName()`)                    |
| run, scan                              | check                                                              |
| BYOK, provider key, OpenRouter         | your AI accounts, connect an AI account                            |
| action plan                            | next steps                                                         |
| visibility (as a nav label)            | Trends                                                             |
| simulated / simulator output           | sample data, "these numbers are made up to show how the app works" |
| Main brand                             | You                                                                |
| Del / Own                              | Delete / This is us                                                |
| latency 1234 ms                        | (don't show it)                                                    |

- Headings say what the reader gets: "Who AI recommends", "Gaining or losing ground", "Websites the
  engines quote", "Your next steps".
- Empty states say why it is empty and the one thing to do.
- Every number has a label in words and, where useful, a comparison ("+3 pts vs previous 30 days").
- Dates: "Dec 11", "3 hours ago". Percentages as whole numbers in the UI _(current practice)_.
- Buttons are verbs: "Add question", "Run a check", "See 2 next steps".
- Showcase visuals always use the fictional Northwind Analytics data and say "Demo data" or "Fictional
  example". Never put a real customer's data in marketing, docs or screenshots.

---

## 10. Accessibility

- Text contrast ≥ 4.5:1 (≥ 3:1 for ≥ 24px or ≥ 18.66px bold); enforced for theme pairs by
  `src/shared/lib/theme-contrast.test.ts`.
- Text ≥ 13px; touch targets ≥ 44px on mobile primary actions.
- Colour is never the only signal (deltas have arrows and signs, chance dots have labels, chart series
  have names).
- Focus: visible 3px violet ring on every interactive element; dialogs and the drawer trap focus; Esc
  closes; focus returns to the trigger.
- Landmarks: `header`, `nav[aria-label]`, `main`; one `h1` per app page.
- No text overlap, clipping or truncation; long words break.

---

## 11. Build and check

**Tokens**

```bash
# edit docs/design/tokens.json, then
python3 scripts/design-tokens.py      # rewrites the signal theme in src/app/globals.css + docs/design/tokens.css
SKIP_ENV_VALIDATION=1 pnpm test       # theme-contrast tests must stay green
```

**Gates (CI runs the first three on every PR)**

```bash
pnpm lint                                   # biome; 0 errors
SKIP_ENV_VALIDATION=1 pnpm typecheck
SKIP_ENV_VALIDATION=1 pnpm test             # vitest
SKIP_ENV_VALIDATION=1 BETTER_AUTH_SECRET=<throwaway 32+ chars> pnpm exec next build --webpack
```

**Visual check (per page, at 1440 / 1024 / 768 / 390)**

```bash
pnpm check:visual http://localhost:5173 / /managed /auth/sign-in        # scripts/visual-check.mjs
CHECK_EMAIL=… CHECK_PASSWORD=… pnpm check:visual http://localhost:5173 /app/<org> /app/<org>/monitor
```

It fails on:

- `document.documentElement.scrollWidth - clientWidth` must be 0 (no horizontal page scroll).
- No element with `text-overflow: ellipsis` or `-webkit-line-clamp`.
- No element with `overflow: hidden|clip` whose text is wider than its box (sr-only excluded).
- No visible text node under 13px; no SVG text under 12px tall.
- No `#` links in the header nav.
- No console errors other than third-party favicon 404s for fictional `.example` domains.
- Welcome tour: at each width, the popover or sheet never intersects the highlighted target, stays inside
  the viewport, holds focus, and closes on Esc.

**Definition of done for a new screen:** uses tokens only (no raw hex in components except the
documented art panel), passes the visual check at four widths, has an empty state, has plain copy,
works with keyboard only, respects reduced motion.

---

## 12. Known risks and open items

- **Billing removed** (MIT open-core cleanup): no Stripe, plans, limits, upgrade prompts or prices
  anywhere. Legacy `organization.plan` / `stripe*` columns and the `webhook_events` table remain in the
  schema only so existing databases and historical migrations stay valid.
- **Legal pages** were trimmed only where they described the removed paid license or launch list;
  they still need a proper legal review.
- **Migration `0026_welcome_tour.sql`** adds `user.tour_completed_at`. Apply it with the normal
  migration flow; it has not been applied to any remote database.
- **Other themes**: the user-selectable `paper` (warm) and `terminal` themes still exist. They are not
  part of Friendly growth; consider removing them or hiding the switcher.
- **Coral as graphic** is 3.39:1 on white: fine for bars, dots and icons, never for small text.
- **Sources data**: many workspaces have almost no source URLs (AI answers mostly come from memory).
  The empty state explains this; do not design pages that depend on rich source data.
- **Seed favicons**: the fictional `.example` domains return 404 from the favicon service; harmless.
- **E2E suite** is manual-only (`workflow_dispatch`) and already had stale text expectations; a few
  regexes were widened for the new copy, but it has not been run against this redesign.
- Trends, AI engines, Activity and Settings pages inherit the look but were not restructured.

---

## 13. Image slots and Higgsfield prompts

The product uses **no photos**. Every visual is CSS/SVG built from real components with fictional data.
There is one _optional_ slot where a rendered 3D image could replace the CSS art; use it only if Alek
wants a richer auth panel. Never reuse another site's images.

### Slot A (optional): auth art panel, 3D variant

- Location: right 56% of `/auth/*` at lg+; 1:1.15 portrait at 1440×900 (≈ 806×900). Mobile keeps the
  CSS band.
- Treatment: place under the existing grain layer; keep the outcome line as live text on top.

**Higgsfield prompt**

> Soft 3D render of three floating rounded dashboard cards in a calm gradient space. Cards are glossy
> white with 24px-radius corners, slightly tilted (−5°, +4°, −2°), showing abstract UI: one with a large
> number and a rising coral line chart, one with five horizontal violet bars of decreasing length, one
> with three short text lines each followed by a row of five small violet dots. No readable text, no
> logos. Background: smooth mesh gradient from coral #F2545B (top left) through soft magenta #B5528F to
> violet #5B4FE0 (bottom right), subtle film grain. Lighting: large soft key light from top left,
> gentle rim light, soft contact shadows under each card (#1D1B33 at 25%). Camera: 50mm, eye level,
> slight three-quarter view, shallow depth of field on the back card. Mood: optimistic, friendly,
> modern SaaS. Palette: #F2545B, #FFE8E6, #5B4FE0, #F3F1FF, #FFFFFF, #1D1B33. Aspect ratio 9:10,
> 2048 px tall, clean negative space in the top-left third for a headline.
>
> Negative prompt: text, letters, numbers, logos, brand marks, people, hands, devices, laptops, phones,
> glassmorphism blur panels, neon, dark background, harsh shadows, clutter, watermark, photographic
> office scenes, red/green traffic-light colours.

### Slot B (optional): blog post cover

- 1200×630 (1.91:1) Open Graph and blog index card.

> Flat-meets-soft-3D illustration of a single rounded speech bubble (coral #F2545B) with a small violet
> #5B4FE0 dot, resting on a gentle upward bar chart made of rounded pastel bars (#F3F1FF, #FFE8E6),
> on a cool white #F7F7FB background with faint grain. Centered composition, generous negative space,
> soft studio light from the top left, soft shadow #1D1B33 at 15%. Friendly, optimistic, minimal.
> Aspect ratio 1.91:1.
>
> Negative prompt: text, logos, people, photo realism, dark mode, neon, busy patterns, watermark.

---

## 14. Short prompt

> Build in the "Friendly growth" style: cool white `#F7F7FB` pages, white 18px-radius cards with a soft
> shadow, Plus Jakarta Sans (14px app base, 800-weight headlines with negative tracking, nothing under
> 13px). Coral `#F2545B`/`#D7354A` only for "you" and primary actions; violet `#5B4FE0` for focus,
> competitors and progress. Good is green `#0E7C5A`, bad is amber `#A65A00`, never red. Pill buttons
> and pill tabs, intent pills, five-dot "chance to win" scale with labels, sparklines, a headline insight
> above at most four KPI cards, and a "next steps" card. Plain business words, no jargon. Text wraps,
> never truncates. Respect reduced motion.

## 15. Full prompt

> You are building screens for AEO Explorer in the **Friendly growth** design system.
>
> **Goal of every screen:** tell a marketer in one sentence whether AI assistants recommend their
> company, then show the evidence, then the next step.
>
> **Tokens.** Use only the CSS variables from `docs/design/tokens.css` (Tailwind utilities `bg-card`,
> `text-muted-foreground`, `bg-coral-soft`, `text-violet`, `bg-good-soft`, etc.). Light: background
> `#F7F7FB`, foreground `#1D1B33`, card `#FFFFFF`, muted `#F0EFF6`, muted text `#5E5C78`, border
> `#D9D8E6`, primary (coral action) `#D7354A`, coral graphic `#F2545B`, coral-soft `#FFE8E6`, violet
> `#5B4FE0`, violet-soft `#F3F1FF`, good `#0E7C5A`/`#E3F4EC`, bad `#A65A00`/`#FCF0DF`. Dark mode values
> are in `tokens.json`.
>
> **Meaning of colour.** Coral = the user's own brand and primary actions only. Violet = focus rings,
> competitors, progress, numbered steps. Categorical series use `--cat-1..8` (colour-blind checked);
> the user's series is always `--chart-1`. Good = green with ↗ and "+", bad = amber with ↘ and "−".
> Red is only for destructive actions and errors.
>
> **Type.** Plus Jakarta Sans 400–800. App base 14/22. Captions 13/18 (the floor). Page title 28/36
> 800 −0.02em. KPI values 40/44 800 tabular. Marketing hero 60/64 800 −0.035em (36/40 mobile).
>
> **Shape and space.** 4px grid. Cards 18px radius, 20px padding, 1px border, shadow
> `0 2px 10px rgba(29,27,51,.06)`. Pills for buttons, badges, tabs. Inputs 12px radius.
>
> **Layout.** App: 256px white sidebar (md+), 64px sticky header, content max 1280px, 16/32px padding;
> below md a left drawer holds the full nav. Marketing: 1200px container, 64px sticky header with links
> to full pages only (never `#` anchors). Grids are `grid-cols-1 [&>*]:min-w-0` on mobile.
>
> **Components to reuse:** HeadlineInsight, KpiCard (max four), Delta, ChanceDots, IntentPill,
> MiniSparkline, RangeTabs (pill tabs), QuestionsTable, ranked bar list, SourceList + SourcesEmpty,
> next-steps card, EmptyState, GrowthPreview, AuthArt, WelcomeTour.
>
> **Page order (app):** PageHeader → headline insight → up to four KPI cards → evidence sections →
> next steps.
>
> **Copy.** Plain business words: questions, sources, AI engines, checks, next steps, share of voice.
> Never prompts, citations, models, runs, BYOK, latency. Every empty state says why and what to do.
> Showcase data is the fictional Northwind Analytics and is labelled as demo data.
>
> **Hard rules.** No text under 13px. No truncation, ellipsis, line-clamp or clipped text; wrap
> instead. No horizontal page scroll at 390px. Keyboard reachable, visible focus, Esc closes overlays.
> Respect `prefers-reduced-motion`. Fonts must be OFL. No warm paper backgrounds, no cobalt blue.
>
> **Check before done:** run the visual check from §11 at 1440, 1024, 768 and 390, plus lint,
> typecheck, tests and a production build.

---

## 16. Reference screenshots

All use the fictional Northwind Analytics demo data (no real customer data).

- Before/after, 1440: [part 1](./screenshots/before-after-1440-part1.jpg) · [part 2](./screenshots/before-after-1440-part2.jpg)
- Before/after, 390: [part 1](./screenshots/before-after-390-part1.jpg) · [part 2](./screenshots/before-after-390-part2.jpg)
- Sign-in split screen at 1440 / 1024 / 768 / 390: [image](./screenshots/auth-sign-in-4-widths.jpg)
- Welcome tour, five steps: [1440](./screenshots/welcome-tour-1440.jpg) · [390](./screenshots/welcome-tour-390.jpg)
