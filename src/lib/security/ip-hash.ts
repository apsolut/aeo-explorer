import "server-only";

import { env } from "@/lib/config/env";
import { clientIpFromHeaders, hmacIpHex, normalizeIp } from "./client-ip";

/**
 * Keyed hash of the caller's (normalised) IP, or null when it cannot be
 * determined. HMAC-SHA256 with a server secret, truncated to 32 hex chars, so
 * raw IPs are never stored or logged and hashes cannot be rebuilt by guessing
 * the small IPv4 space without the secret.
 */
export async function hashClientIp(
  headers: Pick<Headers, "get">,
  secret: string = env.MCP_FAIR_USAGE_SALT || env.BETTER_AUTH_SECRET || "dev-only-mcp-salt",
): Promise<string | null> {
  const ip = normalizeIp(clientIpFromHeaders(headers));
  if (!ip) return null;
  return hmacIpHex(ip, secret);
}
