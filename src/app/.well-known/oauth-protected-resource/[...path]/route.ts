import { auth } from "@/lib/auth/auth";

/**
 * RFC 9728 §3.1 path-inserted form: /.well-known/oauth-protected-resource/api/mcp.
 * This is the URL advertised in the MCP 401 WWW-Authenticate challenge
 * (resource_metadata=...), so MCP clients must be able to fetch it.
 */
export function GET(request: Request) {
  return auth.handler(request);
}

export function HEAD(request: Request) {
  return auth.handler(request);
}
