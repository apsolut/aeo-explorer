import { db } from "@/lib/db/client";
import { createAuth } from "./create-auth";

/** App-wide Better Auth singleton (Phase 2). Config lives in create-auth.ts. */
export const auth = createAuth(db);

export type Session = typeof auth.$Infer.Session;
