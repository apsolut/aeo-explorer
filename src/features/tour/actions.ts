"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth/auth";
import { setTourDone } from "@/lib/auth/tour";

/** Mark the welcome tour as finished or skipped for the signed-in user. Self-scoped. */
export async function completeWelcomeTour(): Promise<{ ok: boolean }> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return { ok: false };
  await setTourDone(session.user.id, true);
  return { ok: true };
}
