import { notFound } from "next/navigation";
import "server-only";

import { getAdminActor } from "@/lib/auth/admin";

/**
 * Layout-level admin gate (SEC-24).
 * All /admin/* routes are protected here so a future admin page cannot accidentally be public.
 * Allowlist absent or email not on it → 404 (never reveal the surface).
 * Thin (no shell) so pages control their own markup (e.g. jobs inspector).
 * The allowlist check itself lives in lib/auth/admin.ts, shared with admin
 * server actions (which must re-check — a layout does not protect endpoints).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await getAdminActor())) notFound();
  return <>{children}</>;
}
