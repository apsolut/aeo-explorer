/**
 * Client IP + privacy-preserving hashing helpers (pure, no server-only so the
 * proxy and route handlers can share them).
 *
 * Precedence mirrors src/proxy.ts: x-real-ip (set by the platform on Vercel),
 * then x-vercel-forwarded-for, then the LAST x-forwarded-for hop (the one our
 * edge appended; earlier hops are client-controlled and spoofable).
 */

export function clientIpFromHeaders(headers: Pick<Headers, "get">): string {
  const realIp = headers.get("x-real-ip")?.trim();
  const vercel = headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  const xff = headers.get("x-forwarded-for");
  const xffLast = xff
    ? xff
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean)
        .pop()
    : undefined;
  return realIp || vercel || xffLast || "unknown";
}

/** Expand an IPv6 address to 8 groups, or null when it is not valid IPv6. */
function expandIpv6(ip: string): string[] | null {
  const bare = ip.split("%")[0] ?? ip;
  const parts = bare.split("::");
  if (parts.length > 2) return null;
  const head = parts[0] ? parts[0].split(":") : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(":") : [];
  if (parts.length === 1 && head.length !== 8) return null;
  const missing = 8 - head.length - tail.length;
  if (missing < 0 || (parts.length === 2 && missing < 1)) return null;
  const groups = [...head, ...Array(parts.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  if (!groups.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  return groups.map((g) => g.toLowerCase().padStart(4, "0"));
}

/**
 * Normalise an IP so trivial rotation does not dodge a per-IP cap: IPv4-mapped
 * IPv6 becomes IPv4, and IPv6 collapses to its /64 (one subscriber's prefix).
 * Returns null when there is no usable address.
 */
export function normalizeIp(raw: string): string | null {
  const ip = raw.trim();
  if (!ip || ip === "unknown") return null;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped?.[1]) return mapped[1];
  if (!ip.includes(":")) return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip) ? ip : null;
  const groups = expandIpv6(ip);
  if (!groups) return null;
  return `${groups.slice(0, 4).join(":")}::/64`;
}

/** HMAC-SHA256(secret, "mcp-ip:" + ip), 32 hex chars. Web Crypto, so it also runs in the proxy. */
export async function hmacIpHex(ip: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`mcp-ip:${ip}`));
  return Array.from(new Uint8Array(sig).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
}
