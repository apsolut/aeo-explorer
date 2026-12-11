# example-notes — EXAMPLE FEATURE, delete me

This feature exists to show every kit pattern in ~300 lines. It is **not** part
of the kit. When you start your product,
delete it in one commit:

1. `git rm -r src/features/example-notes src/app/app/[orgSlug]/notes`
2. Remove `notes` from `src/lib/db/schema/example-notes.ts` (+ barrel line) and
   generate a drop migration once your own tables land (expand-contract: rule 11)
3. Remove the "Notes" item from `src/shared/components/app-shell/sidebar-nav.tsx`
   and the jobs import from `src/app/api/jobs/worker/route.ts`

## What it demonstrates

| Pattern                                                                                                         | Where                                                  |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| ctx-scoped queries via `getOrgDb(ctx)` + org_id filter (rules 1+2)                                              | `queries.ts`                                           |
| `orgAction` pipeline: zod → context → permission → handler (rule 3)                                             | `actions.ts`                                           |
| Plan limit gate before create (`checkLimit`) + paid feature flag (`hasFeature`)                                 | `actions.ts`                                           |
| Idempotent background job, org derived from the row, payload-map extension via declaration merging (rule 7)     | `jobs.ts`                                              |
| Metered + budgeted AI call through the registry, rule 12 fields stored (`summaryModel`, `summaryPromptVersion`) | `jobs.ts`                                              |
| 404-not-403 for cross-org ids                                                                                   | `queries.ts` + the detail page                         |
| Domain table rules: org_id + index, member ownership, cuid2 (rule 8)                                            | `lib/db/schema/example-notes.ts`                       |
| Isolation tests extended to the feature surface                                                                 | `example-notes.test.ts`, `tests/e2e/isolation.spec.ts` |
