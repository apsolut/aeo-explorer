"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { authClient, useSession } from "@/lib/auth/client";
import { acceptInvitation } from "@/features/settings/actions";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Spinner } from "@/shared/components/feedback/spinner";
import { safeRelativePath } from "@/shared/lib/safe-redirect";

function AcceptInviteFlow() {
  const router = useRouter();
  const search = useSearchParams();
  const invitationId = search.get("invitationId");
  const invitedEmail = search.get("email");
  const { data: session, isPending } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  // Graceful ?error from upstream redirects (e.g. magic verify to accept context)
  // Mirrors sign-in: surface token/invalid for magic bounce, silent only for session cases.
  useEffect(() => {
    if (session) return;
    const err = search.get("error");
    if (err) {
      const e = String(err).toLowerCase();
      if (
        e.includes("session") ||
        e.includes("logged") ||
        e.includes("already") ||
        e.includes("signed")
      ) {
        // Silent for session cases; do not bubble
        return;
      }
      if (e.includes("token") || e.includes("invalid") || e.includes("expired")) {
        setError("Magic link is invalid or expired. Request a fresh one.");
      } else if (e.includes("rate") || e.includes("too many") || e.includes("429")) {
        setError("Too many requests. Please wait a minute before trying again.");
      } else {
        setError("Sign-in link error. Please try again or use the links below.");
      }
    }
  }, [search, session]);

  if (!invitationId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Invalid invitation</CardTitle>
          <CardDescription>This link is missing its invitation token.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const selfUrl = `/auth/accept-invite?invitationId=${invitationId}&email=${encodeURIComponent(invitedEmail ?? "")}`;

  async function onAccept() {
    if (!invitationId) return;
    setAccepting(true);
    setError(null);
    try {
      const result = await acceptInvitation(invitationId);
      if (!result.ok) {
        // Server already performed email match + status/expiry checks (SEC-15); map only rate for UX.
        const lower = (result.error ?? "").toLowerCase();
        if (lower.includes("rate") || lower.includes("too many") || lower.includes("429")) {
          setError("Too many requests. Please wait a minute before trying again.");
        } else {
          setError(
            result.error ?? "Unable to accept invitation. It may be expired or already used.",
          );
        }
        return;
      }

      // Activate the joined org (same as before).
      const joinedOrgId = result.data?.joinedOrgId ?? null;
      if (joinedOrgId) {
        try {
          await authClient.organization.setActive({ organizationId: joinedOrgId });
        } catch {
          // Non-fatal; resolver fallback will still pick latest membership.
        }
      }

      // Success toast (visible briefly before nav) + ensure multi-member path lands on newest (invited) when possible.
      toast.success("Invitation accepted. Welcome to the workspace!");

      // Hard assign + refresh for reliable post-accept (avoids client router race with onboarding gate / app resolver + next preservation intent)
      // After join + setActive, /app will land on the active (invited) org.
      // If not onboarded yet, gate will route to personal onboarding first; switcher will expose the new org after.
      const target = safeRelativePath("/app");
      router.replace(target);
      router.refresh();
      if (typeof window !== "undefined") {
        setTimeout(() => {
          if (window.location.pathname.startsWith("/auth") || window.location.pathname === "/") {
            window.location.assign(target);
          }
        }, 120);
      }
    } catch (e: unknown) {
      const err = e as { message?: unknown } | null;
      const msg = String(err?.message ?? e ?? "").toLowerCase();
      if (msg.includes("rate") || msg.includes("too many") || msg.includes("429")) {
        setError("Too many requests. Please wait a minute before trying again.");
      } else {
        setError("Unable to accept invitation. It may be expired or already used.");
      }
    } finally {
      setAccepting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle data-testid="accept-invite-title">Accept workspace invitation</CardTitle>
        <CardDescription>
          {invitedEmail
            ? `You have been invited to join as ${invitedEmail}.`
            : "You have been invited to an AEO Explorer workspace."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {accepting ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner className="size-4" /> Joining workspace…
          </div>
        ) : null}
        {!session && !isPending && !accepting ? (
          <p className="text-sm text-muted-foreground">
            Sign in (or create an account using the exact invited email) to accept this invitation.
          </p>
        ) : null}
        {invitedEmail && session && !accepting ? (
          <p className="text-xs text-muted-foreground">
            Signed in as {session.user?.email}. Ensure this matches the invitation or use the
            invited email.
          </p>
        ) : null}
      </CardContent>
      <CardFooter className="flex flex-col gap-3">
        {session ? (
          <Button className="w-full" onClick={onAccept} disabled={accepting || isPending}>
            {accepting ? "Joining…" : "Accept invitation"}
          </Button>
        ) : (
          <>
            <Button asChild className="w-full">
              <Link href={`/auth/sign-in?next=${encodeURIComponent(selfUrl)}`}>Sign in</Link>
            </Button>
            <Button asChild variant="outline" className="w-full">
              <Link href={`/auth/sign-up?next=${encodeURIComponent(selfUrl)}`}>Create account</Link>
            </Button>
          </>
        )}
        <p className="text-xs text-muted-foreground text-center">
          After accepting you can switch workspaces using the header dropdown if you belong to
          multiple.
        </p>
      </CardFooter>
    </Card>
  );
}

export default function AcceptInvitePage() {
  return (
    <Suspense>
      <AcceptInviteFlow />
    </Suspense>
  );
}
