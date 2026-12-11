import "server-only";

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/auth";
import { env } from "@/lib/config/env";
import { consumeConfirmation } from "@/lib/confirm-actions";
// Kit lifecycle confirmed actions (Phase 9b): registers "account.immediate-erase"
// + "org.immediate-erase". Feature handlers would register the same way.
import "@/lib/lifecycle/confirm";
import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { safeRelativePath } from "@/shared/lib/safe-redirect";

// node:crypto (hashToken) must not run on Edge.
export const runtime = "nodejs";

// Feature confirm handlers register here via side-effect imports (the seam —
// lib never imports features). Kit actions register inside the registry itself.
// e.g. future: import "@/features/merge/confirm";

/**
 * GET /confirm/<token> — the link in the confirmation email. The token IS the
 * authorization (unguessable 256-bit secret in the path, not the ambient
 * cookie), and the consume is an atomic single-use claim, so a prefetch/replay
 * is a no-op. We never leak which failure occurred (expired vs used vs unknown).
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const base = env.NEXT_PUBLIC_APP_URL;
  const redirect = (path: string) => NextResponse.redirect(new URL(path, base), 303);

  // Throttling is not a token-validity signal — give it its own status so an
  // honest user behind a busy IP isn't told their valid link is dead.
  // SEC-18: use trusted IP (prefer x-real-ip; fallback to last xff entry which is platform-added)
  // rather than client-spoofable first x-forwarded-for segment. Also add token-level cap (5/min).
  // IP 10/min alongside. Uses rateLimit (upstash or mem fallback).
  const realIp = req.headers.get("x-real-ip")?.trim();
  const xff = req.headers.get("x-forwarded-for");
  const xffLast = xff
    ? xff
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean)
        .pop()
    : undefined;
  const ip = realIp || xffLast || "unknown";
  const tokenCapKey = `confirm:token:${token}`;
  if (
    !(await rateLimit(`confirm:ip:${ip}`, { limit: 10, windowMs: 60_000 })) ||
    !(await rateLimit(tokenCapKey, { limit: 5, windowMs: 60_000 }))
  ) {
    return redirect("/confirm/result?status=busy");
  }
  // SEC-18 fix applied: XFF spoofing mitigated + per-token cap. (no local.db; rateLimit client is upstash or process Map)

  // Destructive confirm actions must be opened by the signed-in REQUESTER. An
  // anonymous open (a forwarded link, a shared mailbox, or — critically — a mail
  // link-prefetcher like Outlook SafeLinks / Apple Mail Privacy that fetches the
  // URL with no cookies) must NOT execute or burn the token: bounce to sign-in
  // and re-run after auth. consumeConfirmation then binds the claim to this user.
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) {
    return redirect(`/auth/sign-in?next=${encodeURIComponent(`/confirm/${token}`)}`);
  }
  const result = await consumeConfirmation(token, session.user.id);

  if (result.outcome !== "executed") return redirect("/confirm/result?status=invalid");
  // Only honor in-app relative paths from a handler — reject absolute,
  // protocol-relative ("//evil") and backslash-protocol-relative ("/\evil") to
  // close the open-redirect surface the reusable handler seam would invite.
  return redirect(safeRelativePath(result.redirectTo, "/confirm/result?status=done"));
}
