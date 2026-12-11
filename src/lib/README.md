# src/lib — infrastructure layer

Generic, product-agnostic infrastructure. Never imports from `src/features`.

| Module     | Purpose                                                 | Phase |
| ---------- | ------------------------------------------------------- | ----- |
| `config/`  | zod-validated env (`env.ts`), build-time flags          | 0     |
| `db/`      | libSQL client, Drizzle schema, migrations               | 1     |
| `auth/`    | Better Auth config + session helpers                    | 2     |
| `tenancy/` | `getAppContext`, `can()`, `getOrgDb` — THE contract     | 3     |
| `email/`   | Resend client + react-email templates                   | 5     |
| `storage/` | R2 client, presign helpers                              | 6     |
| `jobs/`    | queue port, db adapter, worker runner, handler registry | 6     |
| `ai/`      | transcription/embeddings/LLM ports + adapters           | 7–8b  |

The raw db client (`db/client.ts`) may only be imported inside `src/lib`.
