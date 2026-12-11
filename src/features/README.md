# src/features — domain layer

Product-specific modules, independently evolvable.

- `voice-notes/` — record/upload → transcription pipeline (Phase 7)
- `brand-intel/` — documents, insights, semantic search (Phase 8)
- `tracking/` — LLM visibility tracking: topics, prompts, runs, mentions (Phase 8b)
- `aeo/` — AEO monitor, model viz, real visibility run data transforms to shared charts (model mention color by owned/missing)
- `settings/` — account, org general, members page logic (Phase 3)

## Import rules (violations = task failed)

- May import from `lib/*` and `shared/*`. Never from another feature.
- Never import the raw db client. Data access only through the feature's own
  `queries.ts`; every exported query takes `ctx: AppContext`, obtains its db via
  `getOrgDb(ctx)`, and filters by `ctx.org.id`.

Standard module shape: `actions.ts`, `queries.ts`, `components/`, `jobs.ts`.
