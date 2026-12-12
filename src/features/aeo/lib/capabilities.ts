import { isProtectedOrg } from "@/lib/config/protected-orgs";
import { can, type Role } from "@/lib/tenancy/permissions";

/**
 * What the signed-in member may do in the current workspace, computed once per
 * page and passed to components as plain booleans.
 *
 * This is presentation only. Server actions still enforce the same rules
 * (`aeo:run` in permissions.ts and `assertProtectedAeoWrite` in
 * features/aeo/actions.ts), so hiding a control here never replaces a guard.
 *
 * - `canRun`: may start paid checks and add, edit or delete questions (owner or
 *   admin, `aeo:run`). The Questions screen already hides its forms behind the
 *   same flag, so every "Run a check" / "Add a question" call to action on
 *   other pages must follow it too.
 * - `readOnlyShowcase`: a visitor looking at the operator's showcase workspace.
 */
export interface WorkspaceCapabilities {
  canRun: boolean;
  readOnlyShowcase: boolean;
}

export function workspaceCapabilities(ctx: {
  org: { id: string };
  member: { role: Role };
}): WorkspaceCapabilities {
  const canRun = can(ctx.member.role, "aeo:run");
  return { canRun, readOnlyShowcase: !canRun && isProtectedOrg(ctx.org.id) };
}
