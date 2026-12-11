# src/shared

Cross-cutting UI and utilities. May be imported by `app`, `features`, and `lib`-adjacent code.

- `components/ui/` — shadcn/ui primitives (managed by the shadcn CLI; see `components.json`)
- `components/` — app-shell pieces (sidebar, topbar, org switcher) from Phase 3
- `lib/` — `utils.ts` (cn), hooks, and the `orgAction` server-action wrapper (Phase 3)
