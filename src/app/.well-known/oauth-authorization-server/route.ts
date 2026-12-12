import { auth } from "@/lib/auth/auth";

/**
 * RFC 8414 authorization-server metadata at the site root. better-auth 1.7
 * serves it under the issuer path (/api/auth/.well-known/oauth-authorization-server)
 * and at the path-inserted /.well-known/oauth-authorization-server/api/auth
 * (see ./[...path]/route.ts). Some MCP clients still probe the bare root, so
 * forward to the issuer-path endpoint.
 */
export function GET(request: Request) {
  const url = new URL(request.url);
  url.pathname = "/api/auth/.well-known/oauth-authorization-server";
  return auth.handler(new Request(url, request));
}

export function HEAD(request: Request) {
  const url = new URL(request.url);
  url.pathname = "/api/auth/.well-known/oauth-authorization-server";
  return auth.handler(new Request(url, { method: "HEAD" }));
}
