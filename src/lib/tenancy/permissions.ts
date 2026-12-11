import { ForbiddenError } from "./errors";

/** Tiny role map per blueprint §4 — no RBAC library, on purpose. */
export type Role = "owner" | "admin" | "member";

export const ACTIONS = {
  "org:update": ["owner", "admin"],
  "org:delete": ["owner"],
  "members:invite": ["owner", "admin"],
  // Only an owner may hand out admin. An admin inviting another admin would let
  // privilege spread sideways with no owner in the loop.
  "members:invite-admin": ["owner"],
  "members:remove": ["owner", "admin"],
  "members:promote-owner": ["owner"],
  "content:write": ["owner", "admin", "member"],
  "content:read": ["owner", "admin", "member"],
  "aeo:read": ["owner", "admin", "member"],
  // Members may curate the workspace — add brands, prompts, competitors.
  "aeo:write": ["owner", "admin", "member"],
  // ...but not spend money. A member in the shared showcase workspace can
  // explore every report without being able to trigger a paid run; in their own
  // sandbox they are the owner, so running still works there.
  "aeo:run": ["owner", "admin"],
  // Provider keys are split out of aeo:write on purpose: writing a brand and
  // rewriting the workspace's API credentials are not the same trust level, and
  // sharing one permission let any member swap or wipe the org's keys.
  "aeo:manage-keys": ["owner", "admin"],
} as const satisfies Record<string, readonly Role[]>;

export type ActionName = keyof typeof ACTIONS;

export function can(role: Role, action: ActionName): boolean {
  return (ACTIONS[action] as readonly Role[]).includes(role);
}

export function assertCan(ctx: { member: { role: Role } }, action: ActionName): void {
  if (!can(ctx.member.role, action)) {
    throw new ForbiddenError(action);
  }
}
