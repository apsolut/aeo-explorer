// @vitest-environment node
import { describe, expect, it } from "vitest";
import { hashClientIp } from "./ip-hash";

const h = (ip: string) => new Headers({ "x-real-ip": ip });

describe("hashClientIp", () => {
  it("is stable, keyed, and never contains the raw IP", async () => {
    const a = await hashClientIp(h("203.0.113.7"), "secret-a");
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(a).toBe(await hashClientIp(h("203.0.113.7"), "secret-a"));
    expect(a).not.toContain("203.0.113.7");
    expect(await hashClientIp(h("203.0.113.8"), "secret-a")).not.toBe(a);
    // A different secret gives different hashes (cannot be rebuilt without it).
    expect(await hashClientIp(h("203.0.113.7"), "secret-b")).not.toBe(a);
  });
  it("returns null when the address is unknown", async () => {
    expect(await hashClientIp(new Headers(), "s")).toBeNull();
  });
  it("treats IPv4-mapped IPv6 and the same /64 as one network", async () => {
    expect(await hashClientIp(h("::ffff:203.0.113.7"), "s")).toBe(
      await hashClientIp(h("203.0.113.7"), "s"),
    );
    expect(await hashClientIp(h("2001:db8:1:2::1"), "s")).toBe(
      await hashClientIp(h("2001:db8:1:2::ffff"), "s"),
    );
  });
});
