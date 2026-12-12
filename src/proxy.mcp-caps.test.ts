// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let proxy: typeof import("./proxy").proxy;

const ORIGIN = "https://www.aeo-explorer.de";
const KEYS = ["SHOWCASE_LIMITS_ENABLED", "SHOWCASE_MCP_CONNECT_GLOBAL_DAILY"] as const;
let saved: Record<string, string | undefined> = {};
let n = 0;
const ip = () => `198.51.100.${(n++ % 250) + 1}`;

beforeEach(async () => {
  // Fresh in-memory limiter state per test (the counters are process-wide).
  vi.resetModules();
  ({ proxy } = await import("./proxy"));
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const register = (addr: string) =>
  proxy(
    new NextRequest(`${ORIGIN}/api/auth/oauth2/register`, {
      method: "POST",
      headers: { "x-real-ip": addr, "content-type": "application/json" },
      body: "{}",
    }),
  );
const token = (addr: string, grant: string) =>
  proxy(
    new NextRequest(`${ORIGIN}/api/auth/oauth2/token`, {
      method: "POST",
      headers: { "x-real-ip": addr, "content-type": "application/x-www-form-urlencoded" },
      body: `grant_type=${grant}`,
    }),
  );
const authorize = (addr: string, search = "") =>
  proxy(
    new NextRequest(`${ORIGIN}/api/auth/oauth2/authorize${search}`, {
      headers: { "x-real-ip": addr },
    }),
  );

describe("proxy: MCP connection caps on the live showcase", () => {
  it("does not limit registrations per day when showcase limits are off", async () => {
    const addr = ip();
    for (let i = 0; i < 6; i++) expect((await register(addr)).status).not.toBe(429);
  });

  it("returns 429 + Retry-After on the 4th registration from one IP", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const addr = ip();
    for (let i = 0; i < 3; i++) expect((await register(addr)).status).not.toBe(429);
    const res = await register(addr);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("86400");
    const body = await res.text();
    expect(body).toContain("public live showcase");
    expect(body).toContain("Self-host");
  });

  it("counts only authorization_code grants on /token, not refreshes", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const addr = ip();
    for (let i = 0; i < 10; i++) {
      expect((await token(addr, "refresh_token")).status).not.toBe(429);
    }
    for (let i = 0; i < 3; i++)
      expect((await token(addr, "authorization_code")).status).not.toBe(429);
    expect((await token(addr, "authorization_code")).status).toBe(429);
  });

  it("counts an authorize attempt once (not the consent redirect round-trip)", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const addr = ip();
    for (let i = 0; i < 3; i++) {
      expect((await authorize(addr)).status).toBe(307); // forced consent redirect
      expect((await authorize(addr, "?prompt=consent")).status).not.toBe(429);
    }
    expect((await authorize(addr)).status).toBe(429);
  });

  it("caps new registrations site-wide across IPs", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    process.env.SHOWCASE_MCP_CONNECT_GLOBAL_DAILY = "4";
    for (let i = 0; i < 4; i++) expect((await register(ip())).status).not.toBe(429);
    const res = await register(ip());
    expect(res.status).toBe(429);
    expect(await res.text()).toContain("4 new MCP connections for today");
  });

  it("does not count signed resumes (sig=...) on authorize", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const addr = ip();
    for (let i = 0; i < 10; i++) {
      expect((await authorize(addr, "?prompt=consent&sig=abc&exp=1")).status).not.toBe(429);
    }
    // ...and the real first hits are still counted afterwards.
    for (let i = 0; i < 3; i++) expect((await authorize(addr)).status).toBe(307);
    expect((await authorize(addr)).status).toBe(429);
  });

  it("covers the legacy /api/auth/mcp/* paths too", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const addr = ip();
    const legacyRegister = () =>
      proxy(
        new NextRequest(ORIGIN + "/api/auth/mcp/register", {
          method: "POST",
          headers: { "x-real-ip": addr, "content-type": "application/json" },
          body: "{}",
        }),
      );
    for (let i = 0; i < 3; i++) expect((await legacyRegister()).status).not.toBe(429);
    expect((await legacyRegister()).status).toBe(429);
  });
});
