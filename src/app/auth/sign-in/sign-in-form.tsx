"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient, useSession } from "@/lib/auth/client";
import { isMcpAuthorizeResume, postAuthPath } from "@/lib/auth/oauth-resume";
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

type SignInMode = "password" | "magic";

function SignInForm() {
  const router = useRouter();
  const search = useSearchParams();
  // Sanitize early (defense in depth): ?next from URL or proxy may be attacker supplied.
  // safeRelativePath rejects open-redirects; all callback + router targets use the safe value.
  const rawNext = search.get("next");
  const next = postAuthPath(search, rawNext);
  const { data: session, isPending: sessionPending } = useSession();
  const [mode, setMode] = useState<SignInMode>("password");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  // Redirect already-authenticated users away from sign-in (standard professional pattern)
  // Prevents better-auth from erroring on magicLink when session exists.
  // Production-grade: aggressive replace + hard location fallback for reliable bounce (no flash/errors, Semrush-like).
  // Also handles magic-link verify error= redirects by surfacing graceful message (never crashes UX).
  // Hardened: target-aware fallback (supports next=/auth/accept-invite etc), avoids /app hardcode races.
  // Extra hardened for races: always attempt window fallback on delay if still looks like auth page; uses full target compare.
  useEffect(() => {
    if (!sessionPending && session) {
      let target = next || "/app";
      if (target.startsWith("/auth/sign-in") || target.startsWith("/auth/sign-up")) target = "/app";
      if (isMcpAuthorizeResume(target)) {
        window.location.assign(target);
        return;
      }
      const targetPath = target.split("?")[0] || "/app";
      router.replace(target);
      // Hard fallback if client router doesn't navigate immediately (e.g. during storageState load in e2e or race)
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

  // Surface friendly error from magic-link ?error= (e.g. INVALID_TOKEN on callback bounce) or other.
  // Logged-in case always wins with graceful redirect (no error UI shown to authed users).
  // Always silent redirect for any logged/session error (production: never bubbles).
  // Hardened: covers SESSION_ALREADY_EXISTS (and variants from better-auth verify), structured .code, raw strings.
  useEffect(() => {
    if (session) return;
    const err = search.get("error");
    if (err) {
      const e = String(err).toLowerCase();
      const isSessionErr =
        e.includes("session") ||
        e.includes("logged") ||
        e.includes("already") ||
        e.includes("signed");
      if (isSessionErr) {
        // logged-in error case from magic verify or otherwise (SESSION_ALREADY_EXISTS etc): redirect silently always
        router.replace(safeRelativePath(next));
        return;
      }
      if (e.includes("no-workspace") || e.includes("workspace")) {
        setError("No workspace found. Sign in again or create a new account.");
      } else if (e.includes("token") || e.includes("invalid") || e.includes("expired")) {
        setError("Magic link is invalid or expired. Request a fresh one.");
      } else if (e.includes("rate") || e.includes("too many") || e.includes("429")) {
        setError("Too many requests. Please wait a minute before trying again.");
      } else {
        setError("Sign-in link error. Please try again or use password sign-in.");
      }
    }
  }, [search, session, next, router]);

  if (!sessionPending && session) {
    return null;
  }

  function switchMode(nextMode: SignInMode) {
    setMode(nextMode);
    setError(null);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();

    if (mode === "magic") {
      if (session) {
        let t = safeRelativePath(next) || "/app";
        if (t.startsWith("/auth/sign-in") || t.startsWith("/auth/sign-up")) t = "/app";
        router.replace(t);
        setPending(false);
        return;
      }
      try {
        const { error: magicError } = await authClient.signIn.magicLink({
          email,
          callbackURL: next,
        });
        setPending(false);
        if (magicError) {
          const err = magicError as { message?: unknown; code?: unknown } | null;
          const msg = err?.message ?? err?.code ?? String(magicError);
          const lower = String(msg).toLowerCase();
          // Logged-in or any session error during magic send (incl SESSION_ALREADY_EXISTS): graceful redirect, no error banner (pro UX)
          if (
            session ||
            lower.includes("logged") ||
            lower.includes("session") ||
            lower.includes("already") ||
            lower.includes("signed")
          ) {
            router.replace(safeRelativePath(next));
            return;
          }
          if (lower.includes("rate") || lower.includes("too many") || lower.includes("429")) {
            setError("Too many requests. Please wait a minute before trying again.");
          } else {
            setError("Unable to send magic link. Please try again.");
          }
          return;
        }
        setSentTo(email);
        return;
      } catch (e: unknown) {
        setPending(false);
        const err = e as { message?: unknown; code?: unknown } | null;
        const msgRaw = err?.message ?? err?.code ?? String(e || "");
        const msg = String(msgRaw).toLowerCase();
        if (
          session ||
          msg.includes("logged") ||
          msg.includes("session") ||
          msg.includes("already") ||
          msg.includes("signed")
        ) {
          router.replace(safeRelativePath(next));
          return;
        }
        if (msg.includes("rate") || msg.includes("too many") || msg.includes("429")) {
          setError("Too many requests. Please wait a minute before trying again.");
        } else {
          setError("Could not send magic link. Please try again or use password.");
        }
        return;
      }
    }

    try {
      const { error: signInError } = await authClient.signIn.email({
        email,
        password: String(form.get("password")),
      });
      setPending(false);
      if (signInError) {
        const msg = signInError.message ?? "";
        const lower = msg.toLowerCase();
        if (lower.includes("rate") || lower.includes("too many") || lower.includes("429")) {
          setError("Too many requests. Please wait a minute before trying again.");
        } else {
          // Never surface raw server messages for credential errors (even if normalized by provider); consistent friendly UX + no leak surface.
          setError("Invalid credentials. Please check your email and password.");
        }
        return;
      }
    } catch (e: unknown) {
      setPending(false);
      const err = e as { message?: unknown } | null;
      const msg = String(err?.message ?? e ?? "").toLowerCase();
      if (msg.includes("rate") || msg.includes("too many") || msg.includes("429")) {
        setError("Too many requests. Please wait a minute before trying again.");
      } else if (msg.includes("session") || msg.includes("already") || msg.includes("logged")) {
        router.replace(safeRelativePath(next));
        return;
      } else {
        setError("Invalid credentials. Please check your email and password.");
      }
      return;
    }
    const target = next;
    // Password sign-in is a fetch — Better Auth's 302 to consent is eaten by
    // XHR. Resume authorize with a top-level navigation so the session cookie
    // is sent and consentPage actually runs.
    if (isMcpAuthorizeResume(target)) {
      window.location.assign(target);
      return;
    }
    router.push(target);
    router.refresh();
    // Hardened session timing fix: always schedule hard fallback (covers pw cookie set + useSession + router races in prod/E2E/win).
    // Invite special + general case.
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
  }

  async function onGoogle() {
    setError(null);
    setPending(true);
    try {
      const { error: googleError } = await authClient.signIn.social({
        provider: "google",
        callbackURL: next,
      });
      if (googleError) {
        const err = googleError as { message?: unknown; code?: unknown } | null;
        const gmsg = String(err?.message ?? err?.code ?? "").toLowerCase();
        if (gmsg.includes("session") || gmsg.includes("already") || gmsg.includes("logged")) {
          router.replace(safeRelativePath(next));
        } else {
          setError("Google sign-in failed. Please try again or use email.");
        }
      }
    } catch (e: unknown) {
      const err = e as { message?: unknown } | null;
      const gmsg = String(err?.message ?? e ?? "").toLowerCase();
      if (gmsg.includes("session") || gmsg.includes("already") || gmsg.includes("logged")) {
        router.replace(safeRelativePath(next));
      } else {
        setError("Google sign-in failed. Please try again or use email.");
      }
    } finally {
      setPending(false);
    }
  }

  if (sentTo) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Check your email</CardTitle>
          <CardDescription>We sent a sign-in link — no password needed.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            We emailed a magic link to <span className="font-medium text-foreground">{sentTo}</span>
            . Open it on this device to finish signing in. In dev, the link is printed to the
            terminal.
          </p>
        </CardContent>
        <CardFooter>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => {
              setSentTo(null);
              setError(null);
            }}
          >
            Back to sign in
          </Button>
        </CardFooter>
      </Card>
    );
  }

  const magic = mode === "magic";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in to AEO Explorer</CardTitle>
        <CardDescription>
          {magic
            ? "We'll email you a magic link. No password required."
            : "Welcome back. See where AI recommends you today."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} id="sign-in-form">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input id="email" name="email" type="email" required autoComplete="email" />
            </Field>
            {magic ? null : (
              <Field>
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                />
              </Field>
            )}
            {error ? <FieldError>{error}</FieldError> : null}
          </FieldGroup>
        </form>
      </CardContent>
      <CardFooter className="flex flex-col gap-3">
        <Button
          type="submit"
          form="sign-in-form"
          className="w-full"
          disabled={pending}
          data-testid="sign-in-submit"
        >
          {magic
            ? pending
              ? "Sending…"
              : "Email me a magic link"
            : pending
              ? "Signing in…"
              : "Sign in"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={onGoogle}
          disabled={pending}
        >
          Continue with Google
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          onClick={() => switchMode(magic ? "password" : "magic")}
          disabled={pending}
          data-testid="magic-link-switch"
        >
          {magic ? "Use a password instead" : "Email me a magic link instead"}
        </Button>
        <div className="flex w-full justify-between text-sm text-muted-foreground">
          {magic ? (
            <span />
          ) : (
            <Link className="hover:underline" href="/auth/reset">
              Forgot password?
            </Link>
          )}
          <Link className="hover:underline" href="/auth/sign-up">
            Create account
          </Link>
        </div>
      </CardFooter>
    </Card>
  );
}

export default SignInForm;
