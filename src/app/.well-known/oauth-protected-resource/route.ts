import { auth } from "@/lib/auth/auth";

/**
 * RFC 8414 / RFC 9728 discovery at the site root. better-auth 1.7
 * (@better-auth/mcp, OAuth provider) answers /.well-known/oauth-protected-resource through the
 * auth handler's request hook; some MCP clients probe the root path (or the
 * path-inserted /.well-known/oauth-protected-resource/api/auth form, served by the catch-all auth
 * route). Forward the request unchanged so the plugin sees the root path.
 */
export function GET(request: Request) {
  return auth.handler(request);
}

export function HEAD(request: Request) {
  return auth.handler(request);
}
