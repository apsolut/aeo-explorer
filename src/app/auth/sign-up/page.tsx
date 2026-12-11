import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/auth";
import { safeRelativePath } from "@/shared/lib/safe-redirect";
import SignUpForm from "./sign-up-form";

export default async function SignUpPage({
  searchParams,
}: {
  searchParams?: Promise<{ next?: string | string[] }>;
}) {
  // Production-grade server redirect for logged-in users.
  // Now respects ?next (sanitized) consistent with sign-in (was always /app).
  const sp = await (searchParams ?? Promise.resolve({}));
  let raw = (sp as Record<string, unknown> | null)?.next ?? "/app";
  if (Array.isArray(raw)) raw = raw[0] ?? "/app";
  const rawNext = String(raw);
  const next = safeRelativePath(rawNext);
  // Protect next param: prevent redirect loops (consistent with sign-in page). Only exclude self signin/signup.
  const target =
    next.startsWith("/auth/sign-in") || next.startsWith("/auth/sign-up") ? "/app" : next;
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) {
    redirect(target);
  }
  return (
    <Suspense>
      <SignUpForm />
    </Suspense>
  );
}
