"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { authClient, useSession } from "@/lib/auth/client";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { safeRelativePath } from "@/shared/lib/safe-redirect";

/** Request form when no token is present; new-password form when it is. */
function ResetFlow() {
  const router = useRouter();
  const search = useSearchParams();
  const token = search.get("token");
  const { data: session, isPending: sessionPending } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  // Redirect already-authenticated users away from reset (consistent with sign-in/sign-up).
  // Production-grade silent redirect, no flash.
  // Hardened to match sign-in/sign-up pattern for race-proof + target aware.
  useEffect(() => {
    if (!sessionPending && session) {
      const target = safeRelativePath("/app");
      const targetPath = target.split("?")[0] || "/app";
      router.replace(target);
      if (typeof window !== "undefined") {
        const isAuthOrWrong =
          window.location.pathname.startsWith("/auth") ||
          !window.location.pathname.startsWith(targetPath);
        if (isAuthOrWrong) {
          setTimeout(() => {
            const stillWrong =
              window.location.pathname.startsWith("/auth") ||
              !window.location.pathname.startsWith(targetPath);
            if (stillWrong) {
              window.location.replace(target);
            }
          }, 120);
        }
      }
    }
  }, [session, sessionPending, router]);

  if (!sessionPending && session) {
    return null;
  }

  async function onRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    if (session) {
      router.replace(safeRelativePath("/app"));
      setPending(false);
      return;
    }
    try {
      const { error: requestError } = await authClient.requestPasswordReset({
        email: String(form.get("email")),
        redirectTo: "/auth/reset",
      });
      if (requestError) {
        const err = requestError as { message?: unknown; code?: unknown } | null;
        const msg = err?.message ?? err?.code ?? "";
        const lower = String(msg).toLowerCase();
        if (lower.includes("rate") || lower.includes("too many") || lower.includes("429")) {
          setError("Too many requests. Please wait a minute before trying again.");
        } else {
          setError("Unable to send reset link. Please try again.");
        }
        setPending(false);
        return;
      }
      setSent(true);
    } catch (e: unknown) {
      const err = e as { message?: unknown } | null;
      const msg = String(err?.message ?? e ?? "").toLowerCase();
      if (msg.includes("rate") || msg.includes("too many")) {
        setError("Too many requests. Please wait a minute before trying again.");
      } else {
        setError("Unable to send reset link. Please try again.");
      }
    } finally {
      setPending(false);
    }
  }

  async function onReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    if (session) {
      router.replace(safeRelativePath("/app"));
      setPending(false);
      return;
    }
    try {
      const { error: resetError } = await authClient.resetPassword({
        newPassword: String(form.get("password")),
        token,
      });
      if (resetError) {
        const err = resetError as { message?: unknown; code?: unknown } | null;
        const msg = err?.message ?? err?.code ?? "";
        const lower = String(msg).toLowerCase();
        if (lower.includes("rate") || lower.includes("too many") || lower.includes("429")) {
          setError("Too many requests. Please wait a minute before trying again.");
        } else {
          setError("Unable to reset password. Link may be invalid or expired.");
        }
        setPending(false);
        return;
      }
      router.push("/auth/sign-in");
    } catch (e: unknown) {
      const err = e as { message?: unknown } | null;
      const msg = String(err?.message ?? e ?? "").toLowerCase();
      if (msg.includes("rate") || msg.includes("too many")) {
        setError("Too many requests. Please wait a minute before trying again.");
      } else {
        setError("Unable to reset password. Link may be invalid or expired.");
      }
    } finally {
      setPending(false);
    }
  }

  if (token) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Choose a new password</CardTitle>
          <CardDescription>Existing sessions are signed out after the change.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onReset} id="reset-form">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="password">New password</FieldLabel>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </Field>
              {error ? <FieldError>{error}</FieldError> : null}
            </FieldGroup>
          </form>
        </CardContent>
        <CardFooter>
          <Button type="submit" form="reset-form" className="w-full" disabled={pending}>
            {pending ? "Saving…" : "Set new password"}
          </Button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reset password</CardTitle>
        <CardDescription>
          {sent ? "Check your inbox for the reset link." : "We'll email you a reset link."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onRequest} id="request-form">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input id="email" name="email" type="email" required autoComplete="email" />
            </Field>
            {error ? <FieldError>{error}</FieldError> : null}
          </FieldGroup>
        </form>
      </CardContent>
      <CardFooter>
        <Button type="submit" form="request-form" className="w-full" disabled={pending || sent}>
          {pending ? "Sending…" : sent ? "Sent" : "Send reset link"}
        </Button>
      </CardFooter>
    </Card>
  );
}

export default function ResetPage() {
  return (
    <Suspense>
      <ResetFlow />
    </Suspense>
  );
}
