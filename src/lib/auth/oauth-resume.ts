import { safeRelativePath } from "@/shared/lib/safe-redirect";

/**
 * Same-origin authorize path. Never resume to a client redirect_uri.
 * better-auth 1.7 (@better-auth/mcp / OAuth provider): /api/auth/oauth2/authorize
 * (was /api/auth/mcp/authorize in 1.6.x).
 */
export const MCP_AUTHORIZE_PATH = "/api/auth/oauth2/authorize";

function toSearchParams(
  search: URLSearchParams | Record<string, string | string[] | undefined>,
): URLSearchParams {
  if (search instanceof URLSearchParams) return new URLSearchParams(search);
  const params = new URLSearchParams();
  for (const [key, raw] of Object.entries(search)) {
    if (Array.isArray(raw)) {
      for (const v of raw) params.append(key, v);
    } else if (typeof raw === "string") {
      params.set(key, raw);
    }
  }
  return params;
}

/**
 * If the URL is an MCP authorize bounce (Better Auth loginPage), rebuild the
 * same-origin authorize resume target.
 *
 * The 1.7 provider redirects to the login page with the ORIGINAL authorization
 * query plus a signature (`sig`, `exp`, issued-at). The signature covers the
 * exact parameter set, so every parameter except the app's own `next` is
 * forwarded unchanged — dropping or adding one would invalidate it. Without a
 * signature (plain OAuth params), a client_id plus redirect_uri/response_type
 * marks the bounce. Never treat `redirect_uri` as `next`.
 */
export function mcpAuthorizeResumePath(
  search: URLSearchParams | Record<string, string | string[] | undefined>,
): string | null {
  const params = toSearchParams(search);
  const clientId = params.get("client_id");
  if (!clientId) return null;
  const signed = Boolean(params.get("sig"));
  if (!signed) {
    const redirectUri = params.get("redirect_uri");
    const responseType = params.get("response_type");
    if (!redirectUri && responseType !== "code") return null;
  }
  params.delete("next");
  const qs = params.toString();
  return qs ? `${MCP_AUTHORIZE_PATH}?${qs}` : MCP_AUTHORIZE_PATH;
}

/**
 * Where to send the browser after a successful sign-in.
 * Explicit `next` (consent, invite, …) wins. Otherwise resume authorize when
 * OAuth params are present. Never returns a cross-origin URL.
 */
export function postAuthPath(
  search: URLSearchParams | Record<string, string | string[] | undefined>,
  nextRaw: string | null | undefined,
): string {
  const hasExplicitNext = Boolean(nextRaw && nextRaw !== "/app");
  if (hasExplicitNext) {
    const next = safeRelativePath(nextRaw);
    if (next.startsWith("/auth/sign-in") || next.startsWith("/auth/sign-up")) {
      return mcpAuthorizeResumePath(search) ?? "/app";
    }
    return next;
  }
  return mcpAuthorizeResumePath(search) ?? safeRelativePath(nextRaw ?? "/app");
}

export function isMcpAuthorizeResume(path: string): boolean {
  return path.split("?")[0] === MCP_AUTHORIZE_PATH;
}

/**
 * Unauthenticated consent visit must keep the full (signed) authorization
 * query so consent can continue after sign-in.
 */
export function consentSignInRedirect(
  sp: URLSearchParams | Record<string, string | string[] | undefined>,
): string {
  const params = toSearchParams(sp);
  params.delete("next");
  const qs = params.toString();
  const dest = qs ? `/auth/mcp-consent?${qs}` : "/auth/mcp-consent";
  return `/auth/sign-in?next=${encodeURIComponent(dest)}`;
}

/** Operator kill switch — read at call time so tests and runtime agree. */
export function isMcpDisabled(): boolean {
  const raw = (process.env.MCP_DISABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "*";
}

export function isMcpKillSwitchPath(pathname: string): boolean {
  const p = pathname.replace(/\/$/, "");
  return (
    p === "/api/mcp" ||
    p === "/api/sse" ||
    p.startsWith("/api/auth/oauth2/") ||
    // Legacy 1.6.x MCP OAuth paths: keep covered so old clients get 503, not a 404 path around the switch.
    p.startsWith("/api/auth/mcp/")
  );
}
