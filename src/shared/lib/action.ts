import "server-only";

import type { z } from "zod";
import {
  type ActionName,
  type AppContext,
  assertCan,
  ForbiddenError,
  getAppContext,
  UserFacingError,
} from "@/lib/tenancy";

export type ActionResult<O> =
  | { ok: true; data: O }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Core pipeline with the context injected — unit-testable without a request
 * scope. Production path goes through orgAction below.
 */
export async function runOrgAction<I extends z.ZodType, O>(
  ctx: AppContext,
  schema: I,
  action: ActionName,
  input: unknown,
  handler: (input: z.infer<I>, ctx: AppContext) => Promise<O>,
): Promise<ActionResult<O>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".") || "_";
      const bucket = fieldErrors[key] ?? [];
      bucket.push(issue.message);
      fieldErrors[key] = bucket;
    }
    return { ok: false, error: "Invalid input", fieldErrors };
  }
  try {
    // SEC-06: during soft-delete grace, only the cancel ("org:delete") surface is writable.
    // UI masks content to panel; this hardens direct action calls / stale clients.
    if (ctx.org.pendingDeletion && action !== "org:delete") {
      return { ok: false, error: "Workspace is scheduled for deletion." };
    }
    assertCan(ctx, action);
    const data = await handler(parsed.data, ctx);
    return { ok: true, data };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { ok: false, error: "You don't have permission to do that." };
    }
    if (err instanceof UserFacingError) {
      return { ok: false, error: err.message };
    }
    // Production robustness: never let handler errors reject the action promise.
    // Always settle to typed result. Heuristics below map common cases (rate/dup) to safe msgs only.
    // Only UserFacingError sentinel (SEC-10) or rate/dup heuristics are echoed; raw DB/internal → generic + server log.
    // Prefix length/brace hack removed; explicit sentinel only.
    const raw = err instanceof Error ? err.message : String(err ?? "");
    const lower = raw.toLowerCase();
    if (
      lower.includes("rate") ||
      lower.includes("too many") ||
      lower.includes("429") ||
      lower.includes("rate_limit")
    ) {
      return { ok: false, error: "Too many requests. Please wait a minute before trying again." };
    }
    if (
      lower.includes("already") ||
      lower.includes("exists") ||
      lower.includes("duplicate") ||
      lower.includes("used")
    ) {
      return { ok: false, error: "Unable to complete. It may already exist or be in use." };
    }
    // Log real error server-side; client gets only generic.
    console.error("[runOrgAction] internal error (not user-facing):", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/**
 * The wrapper every server action uses (golden rule 3):
 * zod parse → getAppContext → assertCan → handler → typed result/error.
 * Usage in a feature's actions.ts ("use server"):
 *   export const renameOrg = orgAction(renameSchema, "org:update", async (input, ctx) => {...});
 *   // client calls: renameOrg(orgSlug, { name })
 */
export function orgAction<I extends z.ZodType, O>(
  schema: I,
  action: ActionName,
  handler: (input: z.infer<I>, ctx: AppContext) => Promise<O>,
): (orgSlug: string, input: unknown) => Promise<ActionResult<O>> {
  return async (orgSlug, input) => {
    const ctx = await getAppContext(orgSlug);
    return runOrgAction(ctx, schema, action, input, handler);
  };
}
