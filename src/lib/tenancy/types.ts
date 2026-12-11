/**
 * Client-safe public types from tenancy (Phase 3 contract surfaces).
 * Pure interfaces only. Never import server-only, db, env here.
 * Used by client components (e.g. MembersPanel) for prop shapes without pulling control-plane code.
 * Server code continues to import the full from index (or direct) for functions + types.
 */

import type { Role } from "./permissions";

export type { Role } from "./permissions";

export interface AppContext {
  user: { id: string; email: string; name: string };
  org: {
    id: string;
    slug: string;
    mode: import("@/lib/db/schema").OrgMode;
    /**
     * Phase 9b: when set, the org is soft-deleted (value = deleted_at) and
     * scheduled for hard deletion after the grace window. The org layout
     * replaces children with a "scheduled for deletion — cancel" panel; the
     * hard-delete job re-checks this field before cascading (rule 7).
     */
    pendingDeletion: Date | null;
  };
  member: { id: string; role: Role };
}

export type ContextResolution =
  | { ok: true; ctx: AppContext }
  | { ok: false; reason: "org-not-found" | "not-a-member" };

export interface OrgMemberRow {
  memberId: string;
  role: string;
  userId: string;
  name: string;
  email: string | null; // SEC-08: null for non-owner/admin roles (email PII)
  joinedAt: Date;
}

export interface OrgInvitationRow {
  id: string;
  email: string;
  role: string | null;
  status: string;
  expiresAt: Date;
}
