import { headers } from "next/headers";
import "server-only";

import { auth } from "@/lib/auth/auth";
import { env } from "@/lib/config/env";

/**
 * Platform admin ("master admin") gate. Admins are the emails listed in
 * ADMIN_EMAILS (comma-separated, case-insensitive) — env-based, no DB role.
 *
 * Used by BOTH the /admin layout (page access, SEC-24) and every admin server
 * action: a layout only protects rendering, an action endpoint is directly
 * callable and must re-check on its own.
 */

export function adminAllowlist(): string[] {
  return (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  return adminAllowlist().includes(email.trim().toLowerCase());
}

export interface AdminActor {
  userId: string;
  email: string;
  name: string;
}

/**
 * The signed-in platform admin, or null. Never throws — callers decide whether
 * a miss is a 404 (layout) or an {ok:false} (action).
 */
export async function getAdminActor(): Promise<AdminActor | null> {
  if (adminAllowlist().length === 0) return null;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user.emailVerified) return null;
  if (!isAdminEmail(session.user.email)) return null;
  return { userId: session.user.id, email: session.user.email, name: session.user.name };
}
