// @vitest-environment node
import { describe, expect, it } from "vitest";
import { clientIpFromHeaders, normalizeIp } from "./client-ip";

const h = (o: Record<string, string>) => new Headers(o);

describe("clientIpFromHeaders", () => {
  it("prefers x-real-ip, then x-vercel-forwarded-for, then the LAST x-forwarded-for hop", () => {
    expect(clientIpFromHeaders(h({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }))).toBe(
      "1.1.1.1",
    );
    expect(clientIpFromHeaders(h({ "x-vercel-forwarded-for": "3.3.3.3, 4.4.4.4" }))).toBe(
      "3.3.3.3",
    );
    // First hop is client-controlled (spoofable); the last one is ours.
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "9.9.9.9, 8.8.8.8" }))).toBe("8.8.8.8");
    expect(clientIpFromHeaders(h({}))).toBe("unknown");
  });
});

describe("normalizeIp", () => {
  it("returns null for unknown or garbage", () => {
    expect(normalizeIp("unknown")).toBeNull();
    expect(normalizeIp("")).toBeNull();
    expect(normalizeIp("not-an-ip")).toBeNull();
  });
  it("keeps IPv4 and unwraps IPv4-mapped IPv6", () => {
    expect(normalizeIp("203.0.113.7")).toBe("203.0.113.7");
    expect(normalizeIp("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });
  it("collapses IPv6 to its /64 so rotating the host part does not dodge the cap", () => {
    const a = normalizeIp("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
    const b = normalizeIp("2001:0db8:0001:0002::1");
    expect(a).toBe("2001:0db8:0001:0002::/64");
    expect(b).toBe(a);
    expect(normalizeIp("2001:db8:1:3::1")).not.toBe(a);
    expect(normalizeIp("::1")).toBe("0000:0000:0000:0000::/64");
  });
});
