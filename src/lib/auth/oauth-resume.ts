import { safeRelativePath } from "@/shared/lib/safe-redirect";

/** Same-origin authorize path. Never resume to a client redirect_uri. */
export const MCP_AUTHORIZE_PATH = "/api/auth/mcp/authorize";

const OAUTH_QUERY_KEYS = [
  "client_id",
  "redirect_uri",
  "response_type",
  "scope",
  "state",
  "code_challenge",
  "code_challenge_method",
  "prompt",
  "resource",
  "nonce",
] as const;

function first(value: string | string[] | undefined | null): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function readParam(
  search: URLSearchParams | Record<string, string | string[] | undefined>,
  key: string,
): string | null {
  if (search instanceof URLSearchParams) return search.get(key);
  return first(search[key]);
}

/**
 * If the URL is an MCP authorize bounce (Better Auth loginPage), rebuild a
 * same-origin `/api/auth/mcp/authorize?...` resume target. Allowlisted keys
 * only — never treat `redirect_uri` as `next`.
 */
export function mcpAuthorizeResumePath(
  search: URLSearchParams | Record<string, string | string[] | undefined>,
): string | null {
  const clientId = readParam(search, "client_id");
  if (!clientId) return null;
  const redirectUri = readParam(search, "redirect_uri");
  const responseType = readParam(search, "response_type");
  if (!redirectUri && responseType !== "code") return null;

  const params = new URLSearchParams();
  for (const key of OAUTH_QUERY_KEYS) {
    const value = readParam(search, key);
    if (value) params.set(key, value);
  }
  if (params.get("prompt") !== "consent") params.set("prompt", "consent");
  return `${MCP_AUTHORIZE_PATH}?${params.toString()}`;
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

/** Unauthenticated consent visit must keep consent_code / client_id / scope. */
export function consentSignInRedirect(sp: {
  consent_code?: string;
  client_id?: string;
  scope?: string;
}): string {
  const q = new URLSearchParams();
  if (sp.consent_code) q.set("consent_code", sp.consent_code);
  if (sp.client_id) q.set("client_id", sp.client_id);
  if (sp.scope) q.set("scope", sp.scope);
  const dest = q.size > 0 ? `/auth/mcp-consent?${q.toString()}` : "/auth/mcp-consent";
  return `/auth/sign-in?next=${encodeURIComponent(dest)}`;
}

/** Operator kill switch — read at call time so tests and runtime agree. */
export function isMcpDisabled(): boolean {
  const raw = (process.env.MCP_DISABLED ?? "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes" || raw === "*";
}

export function isMcpKillSwitchPath(pathname: string): boolean {
  const p = pathname.replace(/\/$/, "");
  return p === "/api/mcp" || p === "/api/sse" || p.startsWith("/api/auth/mcp/");
}
