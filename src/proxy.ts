import "server-only";

import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";

import { isMcpDisabled, isMcpKillSwitchPath } from "@/lib/auth/oauth-resume";
import { env } from "@/lib/config/env";
import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { clientIpFromHeaders, hmacIpHex, normalizeIp } from "@/lib/security/client-ip";
import { checkMcpConnectionCap, type McpConnectKind } from "@/lib/showcase/enforce";

/** Edge-safe nonce generator (middleware runtime has no Node crypto). */
function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  // btoa on binary string, strip chars unsafe for attr value
  return btoa(String.fromCharCode(...bytes)).replace(/[^a-zA-Z0-9]/g, "");
}

/**
 * Optimistic redirect UX only (tenancy golden rule 3): a cookie sniff, not
 * authorization. Real auth happens in layouts and actions via getAppContext.
 *
 * Production hardening (Ahrefs/Semrush parity): attach security headers
 * UNCONDITIONALLY (CSP/HSTS/X-Content etc, frame-ancestors, upgrade-insecure) on /app paths + all /api paths
 * (public and protected). CSP nonce-based (SEC-12) for Next + shadcn + recharts.
 * Session cookie gate ONLY applies to /app paths (never redirect public APIs,
 * webhooks, health, auth callbacks). Headers always present (happy, errors, redirects).
 * Nonce-based CSP applied (SEC-12); nonce forwarded for Next + custom style usage.
 */
function clientIp(request: NextRequest): string {
  return clientIpFromHeaders(request.headers);
}

/** Keyed hash of the caller's IP for connection caps (never the raw address). */
async function hashedIp(request: NextRequest): Promise<string | null> {
  const ip = normalizeIp(clientIp(request));
  if (!ip) return null;
  return hmacIpHex(ip, env.MCP_FAIR_USAGE_SALT || env.BETTER_AUTH_SECRET || "dev-only-mcp-salt");
}

/** Only authorization-code exchanges open a NEW connection; refreshes do not. */
async function isCodeExchange(request: NextRequest): Promise<boolean> {
  try {
    const raw = await request.clone().text();
    const type = request.headers.get("content-type") ?? "";
    const grant = type.includes("application/json")
      ? (JSON.parse(raw) as { grant_type?: string }).grant_type
      : new URLSearchParams(raw).get("grant_type");
    return grant === "authorization_code";
  } catch {
    return true; // unreadable body: count it (conservative)
  }
}

function connectionRefused(message: string, retryAfterSec: number) {
  return new NextResponse(message, {
    status: 429,
    headers: { "Retry-After": String(retryAfterSec), "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isAppPath = pathname === "/app" || pathname.startsWith("/app/");
  const isProd = env.NODE_ENV === "production";

  if (isMcpKillSwitchPath(pathname) && isMcpDisabled()) {
    return new NextResponse("MCP disabled", { status: 503 });
  }

  // Demo caps on the MCP connection flow (showcase only; no-op when limits are off):
  // per-IP/day on register, authorize and code exchange + a site-wide daily cap.
  const trimmed = pathname.replace(/\/$/, "");
  let connectKind: McpConnectKind | null = null;
  // better-auth 1.7 serves the OAuth provider at /api/auth/oauth2/*; the legacy
  // 1.6.x /api/auth/mcp/* paths stay covered so old clients cannot route around.
  const oauthPath = trimmed.replace("/api/auth/mcp/", "/api/auth/oauth2/");
  if (oauthPath === "/api/auth/oauth2/register" && request.method === "POST")
    connectKind = "register";
  else if (oauthPath === "/api/auth/oauth2/token" && request.method === "POST") {
    // Only authorization_code grants open a new connection; refresh_token is not counted.
    if (await isCodeExchange(request)) connectKind = "token";
  } else if (oauthPath === "/api/auth/oauth2/authorize" && request.method === "GET") {
    // Count a connection attempt once. The consent redirect below re-hits this
    // path with prompt=consent, and login/consent resumes carry a signed query
    // (sig=...); neither is a new attempt. (/oauth2/consent and /oauth2/continue
    // are later steps of the same attempt and are not counted.)
    const prompts = request.nextUrl.searchParams.getAll("prompt");
    const alreadySingleConsent = prompts.length === 1 && prompts[0] === "consent";
    if (!request.nextUrl.searchParams.has("sig") && !alreadySingleConsent)
      connectKind = "authorize";
  }
  if (connectKind) {
    try {
      const refused = await checkMcpConnectionCap(connectKind, await hashedIp(request));
      if (refused) return connectionRefused(refused.message, refused.retryAfterSec);
    } catch (err) {
      console.error("[mcp] connection limiter unavailable", err);
      return connectionRefused("MCP connections are temporarily unavailable. Try again later.", 60);
    }
  }

  const registerPath = pathname.replace(/\/$/, "") === "/api/auth/oauth2/register";
  if (registerPath && request.method === "POST") {
    const allowed = await rateLimit(`mcp:dcr:${clientIp(request)}`, {
      limit: 10,
      windowMs: 60_000,
    });
    if (!allowed) {
      return new NextResponse("Too many requests", { status: 429 });
    }
  }

  // Force the consent screen on every MCP authorization (prompt=consent), so a
  // previously granted consent never silently re-issues a code to a client.
  // better-auth 1.7 serves authorize at /api/auth/oauth2/authorize. Matcher MUST
  // include /api/:path*. See src/proxy.test.ts (P0-1). Signed resume queries
  // (sig=...) are left untouched: changing prompt would break the signature,
  // and they already went through this redirect on the first authorize hit.
  const authorizePath = pathname.replace(/\/$/, "") === "/api/auth/oauth2/authorize";
  if (authorizePath && !request.nextUrl.searchParams.has("sig")) {
    const prompts = request.nextUrl.searchParams.getAll("prompt");
    const alreadySingleConsent = prompts.length === 1 && prompts[0] === "consent";
    if (!alreadySingleConsent) {
      const forced = request.nextUrl.clone();
      forced.searchParams.delete("prompt");
      forced.searchParams.set("prompt", "consent");
      return NextResponse.redirect(forced);
    }
  }
  // Generate per-request nonce for CSP (SEC-12). Used in both CSP header and x-nonce forwarding.
  const nonce = generateNonce();

  // Always attach security headers (CSP/HSTS + baseline) for SaaS grade on protected routes.
  // Applied UNCONDITIONALLY to /app/* and /api/* for zero-leak header coverage.
  // Covers both happy-path responses, errors and auth-redirects (no leaks of missing headers).
  const attachSecurityHeaders = (res: NextResponse) => {
    res.headers.set("X-Content-Type-Options", "nosniff");
    res.headers.set("X-Frame-Options", "DENY");
    res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    // Unconditional HSTS (belt + vercel.json blanket) — harmless on non-https, matches Ahrefs zero-trust.
    res.headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
    // SEC-12: nonce-based CSP (Next 15+/16 supports x-nonce for auto nonce attrs on framework scripts).
    // script-src stays nonce-strict (the XSS-critical directive).
    const scriptSrc = isProd
      ? `script-src 'self' 'nonce-${nonce}'`
      : `script-src 'self' 'nonce-${nonce}' 'unsafe-eval'`;
    // style-src allows inline: React style={{}} ATTRIBUTES cannot carry a nonce, and a nonce's
    // presence voids 'unsafe-inline' — so the previous nonce-only policy silently stripped every
    // inline style (all recharts marks, sparkline heights, chart bar widths rendered transparent).
    // Style injection is a far weaker vector than script injection; scripts remain nonced.
    const styleSrc = `style-src 'self' 'unsafe-inline'`;
    const csp = [
      "default-src 'self'",
      scriptSrc,
      styleSrc,
      "img-src 'self' data: https:",
      "font-src 'self' data:",
      "connect-src 'self' https:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      "media-src 'self' data: https:",
      "worker-src 'self' blob:",
      "upgrade-insecure-requests",
    ].join("; ");
    res.headers.set("Content-Security-Policy", csp);
    return res;
  };

  try {
    const sessionCookie = getSessionCookie(request);

    if (isAppPath && !sessionCookie) {
      const signIn = new URL("/auth/sign-in", request.url);
      const fullNext = pathname + (request.nextUrl.search || "");
      signIn.searchParams.set("next", fullNext.length > 1 ? fullNext : "/app");
      const redirect = NextResponse.redirect(signIn);
      return attachSecurityHeaders(redirect);
    }

    // Forward nonce on the *request* so that headers() inside server components (layout, etc)
    // and SSR render of "use client" components sees x-nonce for passing to <style nonce> etc.
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-nonce", nonce);

    // Unconditional headers for /app/* + /api/* (api calls never redirected by cookie gate)
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    return attachSecurityHeaders(response);
  } catch {
    // Cookie gate must never 500 / crash protected routes (edge case: malformed req, lib transient).
    // Graceful: fall back to sign-in (optimistic UX) ONLY for app paths; real auth still enforced server-side.
    // Hardened: always carry next (like happy path) so post-error bounce lands user where intended.
    if (isAppPath) {
      const signIn = new URL("/auth/sign-in", request.url);
      const fullNext = pathname + (request.nextUrl.search || "");
      signIn.searchParams.set("next", fullNext.length > 1 ? fullNext : "/app");
      const redirect = NextResponse.redirect(signIn);
      return attachSecurityHeaders(redirect);
    }
    // For api paths (or others): return next with full security headers, no redirect/crash.
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-nonce", nonce);
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    return attachSecurityHeaders(response);
  }
}

export const config = {
  matcher: ["/app", "/app/:path*", "/api", "/api/:path*"],
};

// Export alias for any legacy code that expects a `middleware` named export (Next 16 proxy convention primary).
export { proxy as middleware };
