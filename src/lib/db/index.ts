// Drizzle + libSQL client and schema (Phase 1).
// Golden rule 1: this module is importable only inside src/lib.
export { type Db, db } from "./client";
export * from "./schema";
