import { auth } from "@/lib/auth/auth";

/**
 * RFC 8414 §3.1 path-inserted form: /.well-known/oauth-authorization-server/api/auth
 * for issuer http(s)://host/api/auth. The plugin's request hook matches on the
 * request path, so forward unchanged.
 */
export function GET(request: Request) {
  return auth.handler(request);
}

export function HEAD(request: Request) {
  return auth.handler(request);
}
