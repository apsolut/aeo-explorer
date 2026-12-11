# chat — the flagship example: chat with your workspace data

Full Vercel AI SDK integration (Annex A §7 pattern), built to be EXTENDED:
streaming `useChat` UI, persistent threads, and typed tools over the
workspace's real data. **Never text-to-SQL** — every tool is a closure over
`AppContext` calling ctx-scoped queries, so the AI inherits all tenancy
guarantees for free.

Needs `ANTHROPIC_API_KEY` in `.env.local`; the UI says so until it's set.

## Extend it for your product

1. **Add tools** in `tools.ts` — call YOUR feature's `queries.ts`:

```ts
my_metric: tool({
  description: "…",
  inputSchema: z.object({ from: z.string() }),
  execute: async ({ from }) => myFeatureQuery(ctx, from), // ctx-scoped = tenant-safe
}),
```

2. **Tune the system prompt** in `prompt.ts` — bump `version`, update
   `evals/chat-system.json`, and `bun eval` gates the change (rule 12).
3. **Swap the model** in `lib/ai/registry.ts` (`MODELS.chat`) — one line.

## Guarantees baked in

| Concern                                                                                       | Where                                                                 |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Tenancy: tools can only see the caller's org                                                  | `tools.ts` closures over ctx; cross-org thread/api → 404 (e2e-tested) |
| Cost: per-org daily token budget + per-member rate limit + kill switch (`JOBS_DISABLED=chat`) | route pre-checks; `usage_events` row per turn                         |
| Reproducibility (rule 12): `model` + `prompt_version` on every assistant message              | `persistence.ts`                                                      |
| Prompt-injection posture: tool results are data, not instructions                             | system prompt (eval-gated)                                            |
| DB is the source of truth: client sends only the newest message                               | route + `ChatPanel` transport                                         |
