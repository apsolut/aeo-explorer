// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getShowcaseLimits, SHOWCASE_DEFAULTS } from "./limits";

// Own file: the site-wide counters are process-wide, so they need fresh module state.
const KEYS = [
  "SHOWCASE_LIMITS_ENABLED",
  "SHOWCASE_MCP_GLOBAL_DAILY",
  "SHOWCASE_MCP_CONNECT_IP_DAILY",
  "SHOWCASE_MCP_CONNECT_GLOBAL_DAILY",
  "SHOWCASE_MCP_DAILY_LIMIT",
] as const;
let saved: Record<string, string | undefined> = {};
let n = 0;
let checkMcpConnectionCap: typeof import("./enforce").checkMcpConnectionCap;
let checkMcpGlobalCalls: typeof import("./enforce").checkMcpGlobalCalls;
const id = (p: string) => `${p}-${n++}`;

beforeEach(async () => {
  // Fresh in-memory limiter state per test (the counters are process-wide).
  vi.resetModules();
  ({ checkMcpConnectionCap, checkMcpGlobalCalls } = await import("./enforce"));
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("showcase defaults stay well below 100 a day", () => {
  it("per-user, site-wide calls and connections are all under 100", () => {
    const l = getShowcaseLimits({ SHOWCASE_LIMITS_ENABLED: "true" });
    expect(SHOWCASE_DEFAULTS.mcpDailyLimit).toBeLessThan(100);
    expect(l.mcpDailyLimit).toBe(50);
    expect(l.mcpGlobalDaily).toBe(60);
    expect(l.mcpConnectGlobalDaily).toBe(20);
    expect(l.mcpConnectIpDaily).toBe(3);
  });
  it("are all off for self-hosters", () => {
    const l = getShowcaseLimits({});
    expect([l.mcpGlobalDaily, l.mcpConnectGlobalDaily, l.mcpConnectIpDaily]).toEqual([
      null,
      null,
      null,
    ]);
  });
  it("can be tuned or switched off with env vars", () => {
    const l = getShowcaseLimits({
      SHOWCASE_LIMITS_ENABLED: "true",
      SHOWCASE_MCP_GLOBAL_DAILY: "0",
      SHOWCASE_MCP_CONNECT_GLOBAL_DAILY: "5",
    });
    expect(l.mcpGlobalDaily).toBeNull();
    expect(l.mcpConnectGlobalDaily).toBe(5);
  });
});

describe("checkMcpGlobalCalls (site-wide daily MCP calls)", () => {
  it("is a no-op when showcase limits are off", async () => {
    for (let i = 0; i < 200; i++) expect(await checkMcpGlobalCalls()).toBeNull();
  });

  it("refuses once all visitors together used the daily allowance", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    process.env.SHOWCASE_MCP_GLOBAL_DAILY = "3";
    for (let i = 0; i < 3; i++) expect(await checkMcpGlobalCalls()).toBeNull();
    const msg = await checkMcpGlobalCalls();
    expect(msg).toContain("total of 3 MCP calls for today");
    expect(msg).toContain("Try again tomorrow");
    expect(msg).toContain("Self-host");
  });
});

describe("checkMcpConnectionCap (MCP OAuth flow)", () => {
  it("is a no-op when showcase limits are off", async () => {
    const ip = id("ip");
    for (let i = 0; i < 50; i++) expect(await checkMcpConnectionCap("register", ip)).toBeNull();
  });

  it("allows 3 per IP per day per step, then refuses with a 24h retry", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const ip = id("ip");
    for (const kind of ["register", "authorize", "token"] as const) {
      for (let i = 0; i < 3; i++) expect(await checkMcpConnectionCap(kind, ip)).toBeNull();
      const refused = await checkMcpConnectionCap(kind, ip);
      expect(refused?.message).toContain("limit 3 per day");
      expect(refused?.message).toContain("Self-host");
      expect(refused?.retryAfterSec).toBe(86_400);
    }
    // another network is unaffected
    expect(await checkMcpConnectionCap("register", id("ip"))).toBeNull();
  });

  it("caps new registrations site-wide (default 20/day) even from many IPs", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    for (let i = 0; i < 20; i++)
      expect(await checkMcpConnectionCap("register", id("ip"))).toBeNull();
    const refused = await checkMcpConnectionCap("register", id("ip"));
    expect(refused?.message).toContain("20 new MCP connections for today");
    // Code exchanges have their own site-wide counter, authorize has none.
    expect(await checkMcpConnectionCap("token", id("ip"))).toBeNull();
    expect(await checkMcpConnectionCap("authorize", id("ip"))).toBeNull();
  });

  it("works without a known IP (site-wide cap still applies)", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    process.env.SHOWCASE_MCP_CONNECT_GLOBAL_DAILY = "2";
    expect(await checkMcpConnectionCap("token", null)).toBeNull();
    expect(await checkMcpConnectionCap("token", null)).toBeNull();
    expect(await checkMcpConnectionCap("token", null)).not.toBeNull();
  });
});
