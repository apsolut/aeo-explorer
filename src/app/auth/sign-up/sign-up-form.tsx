"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { safeRelativePath } from "@/shared/lib/safe-redirect";

function SignUpForm() {
  const router = useRouter();
  const search = useSearchParams();
  // Sanitize early: prevents any open-redirect leakage in post-signup router targets / fallbacks.
  const rawNext = search.get("next") ?? "/app";
  const next = safeRelativePath(rawNext);
  const { data: session, isPending: sessionPending } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);

  // Redirect logged-in users (consistent with sign-in)
  // Production-grade: aggressive + fallback for reliable no-error UX on logged visits.
  // Hardened target-aware to support next= other paths (accept-invite etc).
  // Extra hardened: longer delay + href check for invite next preservation races.
  useEffect(() => {
    if (!sessionPending && session) {
      let target = safeRelativePath(next) || "/app";
      if (target.startsWith("/auth/sign-in") || target.startsWith("/auth/sign-up")) target = "/app";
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
              !window.location.pathname.startsWith(targetPath) ||
              !window.location.href.includes(target.split("?")[0] || "");
            if (stillWrong) {
              window.location.replace(target);
            }
          }, 120);
        }
      }
    }
  }, [session, sessionPending, router, next]);

  if (!sessionPending && session) {
    return null;
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    if (session) {
      let t = safeRelativePath(next) || "/app";
      if (t.startsWith("/auth/sign-in") || t.startsWith("/auth/sign-up")) t = "/app";
      router.replace(t);
      setPending(false);
      return;
    }
    try {
      const { data: signUpData, error: signUpError } = await authClient.signUp.email({
        name: String(form.get("name")),
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (signUpError) {
        const err = signUpError as { message?: unknown; code?: unknown } | null;
        const msg = err?.message ?? err?.code ?? "";
        const lower = String(msg).toLowerCase();
        if (lower.includes("rate") || lower.includes("too many") || lower.includes("429")) {
          setError("Too many requests. Please wait a minute before trying again.");
        } else {
          // Generic error (no "email exists" / "already" leak for user enumeration prevention) — SEC-25
          setError("Unable to create account. Please try again.");
        }
        setPending(false);
        return;
      }
      // Production requires email verification — no session token until they click the link.
      if (!signUpData || !("token" in signUpData) || !signUpData.token) {
        setCheckEmail(true);
        setPending(false);
        return;
      }
      // Hardened for session timing / cookie propagation after signUp (pw path lands new user -> /app gate).
      const target = safeRelativePath(next);
      router.push(target);
      router.refresh();
      if (typeof window !== "undefined") {
        setTimeout(() => {
          const stillOnAuth =
            window.location.pathname.startsWith("/auth") ||
            !window.location.pathname.startsWith(target.split("?")[0] || "/app");
          if (stillOnAuth) {
            window.location.replace(target);
          }
        }, 150);
      }
    } catch (e: unknown) {
      const err = e as { message?: unknown } | null;
      const msg = String(
        ((err as { message?: unknown })?.message ?? e ?? "") as string,
      ).toLowerCase();
      if (msg.includes("session") || msg.includes("already") || msg.includes("logged")) {
        router.replace(safeRelativePath(next));
      } else {
        setError("Unable to create account. Please try again."); // SEC-25 generic (no enumeration)
      }
    } finally {
      setPending(false);
    }
  }

  if (checkEmail) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Check your email</CardTitle>
          <CardDescription>
            We sent a verification link. Open it to finish creating your account, then sign in.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Link href="/auth/sign-in" className="text-sm underline">
            Back to sign in
          </Link>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create your AEO Explorer account</CardTitle>
        <CardDescription>
          Your login opens the live showcase: real AI visibility checks, kept short and capped. A
          workspace is created for you automatically.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} id="sign-up-form">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <Input id="name" name="name" required autoComplete="name" />
            </Field>
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input id="email" name="email" type="email" required autoComplete="email" />
              <FieldDescription>We send a verification link on sign-up.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="password">Password</FieldLabel>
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
      <CardFooter className="flex flex-col gap-3">
        <Button
          type="submit"
          form="sign-up-form"
          className="w-full"
          disabled={pending}
          data-testid="sign-up-submit"
        >
          {pending ? "Creating account…" : "Sign up"}
        </Button>
        <p className="text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link className="hover:underline" href="/auth/sign-in">
            Sign in
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}

export default SignUpForm;
