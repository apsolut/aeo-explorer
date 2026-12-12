// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkMcpFairUsage, checkMcpIpBurst } from "./enforce";
import { resetMemoryFairUsage } from "./fair-usage-store";
import { getMcpFairUsage, MCP_FAIR_USAGE_DEFAULTS } from "./limits";

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const KEYS = [
  "SHOWCASE_LIMITS_ENABLED",
  "MCP_FAIR_USAGE_MAX_QUESTIONS",
  "MCP_FAIR_USAGE_WINDOW_DAYS",
  "SHOWCASE_MCP_IP_RPM",
  "SHOWCASE_MCP_IP_HOURLY",
] as const;

let saved: Record<string, string | undefined> = {};
let n = 0;
const id = (p: string) => `${p}-${Date.now()}-${n++}`;
const T0 = Date.UTC(2026, 11, 12, 12, 0, 0);

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
  resetMemoryFairUsage();
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("getMcpFairUsage config", () => {
  it("is off for self-hosters by default", () => {
    const fu = getMcpFairUsage({});
    expect(fu.enabled).toBe(false);
    expect(fu.ipRpm).toBeNull();
    expect(fu.ipHourly).toBeNull();
  });

  it("is on out of the box on the showcase: 4 questions per 7 days", () => {
    const fu = getMcpFairUsage({ SHOWCASE_LIMITS_ENABLED: "true" });
    expect(fu.enabled).toBe(true);
    expect(fu.maxQuestions).toBe(4);
    expect(fu.windowMs).toBe(WEEK);
    expect(fu.ipRpm).toBe(MCP_FAIR_USAGE_DEFAULTS.ipRpm);
    expect(fu.ipHourly).toBe(MCP_FAIR_USAGE_DEFAULTS.ipHourly);
  });

  it("can be raised, shortened, or switched off with env vars", () => {
    const raised = getMcpFairUsage({
      SHOWCASE_LIMITS_ENABLED: "true",
      MCP_FAIR_USAGE_MAX_QUESTIONS: "10",
      MCP_FAIR_USAGE_WINDOW_DAYS: "1",
    });
    expect(raised.maxQuestions).toBe(10);
    expect(raised.windowMs).toBe(DAY);
    expect(
      getMcpFairUsage({ SHOWCASE_LIMITS_ENABLED: "true", MCP_FAIR_USAGE_MAX_QUESTIONS: "0" })
        .enabled,
    ).toBe(false);
    // A self-hoster can opt in without the showcase flag.
    const optIn = getMcpFairUsage({ MCP_FAIR_USAGE_MAX_QUESTIONS: "3" });
    expect(optIn.enabled).toBe(true);
    expect(optIn.maxQuestions).toBe(3);
    expect(optIn.ipRpm).toBeNull();
  });

  it("falls back to defaults on junk values", () => {
    const fu = getMcpFairUsage({
      SHOWCASE_LIMITS_ENABLED: "true",
      MCP_FAIR_USAGE_MAX_QUESTIONS: "abc",
      MCP_FAIR_USAGE_WINDOW_DAYS: "-2",
    });
    expect(fu.maxQuestions).toBe(4);
    expect(fu.windowMs).toBe(WEEK);
  });
});

describe("checkMcpFairUsage (memory backend)", () => {
  it("does nothing when fair usage is off (self-host default)", async () => {
    const user = id("u");
    for (let i = 0; i < 50; i++) expect(await checkMcpFairUsage(user, id("ip"), T0)).toBeNull();
  });

  it("allows questions 1-4 and blocks the 5th for 7 days with a clear message", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const user = id("u");
    const ip = id("ip");
    for (let i = 1; i <= 4; i++) {
      expect(await checkMcpFairUsage(user, ip, T0 + i * 1000), `question ${i}`).toBeNull();
    }
    const fifthAt = T0 + 5000;
    const msg = await checkMcpFairUsage(user, ip, fifthAt);
    expect(msg).toContain("4 questions per 7 days");
    expect(msg).toContain(new Date(fifthAt + WEEK).toISOString());
    expect(msg).toContain("about 7 days");
    expect(msg).toContain("self-host");
    expect(msg).toContain("BYOK");
    expect(msg).toContain("/managed");
    // Stays blocked, with the SAME reset time (no sliding extension).
    const later = await checkMcpFairUsage(user, ip, fifthAt + 3 * DAY);
    expect(later).toContain(new Date(fifthAt + WEEK).toISOString());
    expect(later).toContain("about 4 days");
  });

  it("blocks a fresh account/token from the same IP", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const ip = id("ip");
    const first = id("u");
    for (let i = 0; i < 4; i++) expect(await checkMcpFairUsage(first, ip, T0)).toBeNull();
    expect(await checkMcpFairUsage(first, ip, T0)).toContain("fair-usage limit");
    // New user, same IP: refused straight away, nothing left to burn.
    expect(await checkMcpFairUsage(id("fresh"), ip, T0 + 1000)).toContain("fair-usage limit");
    expect(await checkMcpFairUsage(id("fresh2"), ip, T0 + 2000)).toContain("fair-usage limit");
  });

  it("blocks the same account when it hops to a new IP", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const user = id("u");
    for (let i = 0; i < 4; i++) expect(await checkMcpFairUsage(user, id("ip"), T0)).toBeNull();
    expect(await checkMcpFairUsage(user, id("ip"), T0 + 1000)).toContain("fair-usage limit");
  });

  it("an unrelated user on another IP is not affected", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const a = id("u");
    const ipA = id("ip");
    for (let i = 0; i < 5; i++) await checkMcpFairUsage(a, ipA, T0);
    expect(await checkMcpFairUsage(id("other"), id("ip"), T0 + 1000)).toBeNull();
  });

  it("still counts per user when the IP is unknown", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const user = id("u");
    for (let i = 0; i < 4; i++) expect(await checkMcpFairUsage(user, null, T0)).toBeNull();
    expect(await checkMcpFairUsage(user, null, T0)).toContain("fair-usage limit");
    // Unknown IPs must not all share one bucket.
    expect(await checkMcpFairUsage(id("other"), null, T0)).toBeNull();
  });

  it("resets after 7 days: blocked just before, allowed again just after", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const user = id("u");
    const ip = id("ip");
    for (let i = 0; i < 4; i++) await checkMcpFairUsage(user, ip, T0);
    const blockedAt = T0 + 1000;
    expect(await checkMcpFairUsage(user, ip, blockedAt)).toContain("fair-usage limit");
    expect(await checkMcpFairUsage(user, ip, blockedAt + WEEK - 1)).toContain("fair-usage limit");
    // 7 days later: a fresh allowance of 4.
    for (let i = 1; i <= 4; i++) {
      expect(await checkMcpFairUsage(user, ip, blockedAt + WEEK + i), `again ${i}`).toBeNull();
    }
    expect(await checkMcpFairUsage(user, ip, blockedAt + WEEK + 10)).toContain("fair-usage limit");
  });

  it("an idle week also resets the counter without a block", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const user = id("u");
    for (let i = 0; i < 3; i++) await checkMcpFairUsage(user, null, T0);
    for (let i = 0; i < 4; i++) {
      expect(await checkMcpFairUsage(user, null, T0 + WEEK + 1)).toBeNull();
    }
  });

  it("is atomic for concurrent calls: exactly 4 of 10 get through", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    const user = id("u");
    const ip = id("ip");
    const results = await Promise.all(
      Array.from({ length: 10 }, () => checkMcpFairUsage(user, ip, T0)),
    );
    expect(results.filter((r) => r === null)).toHaveLength(4);
  });

  it("honours a self-hosted override (limit 2 per 1 day)", async () => {
    process.env.MCP_FAIR_USAGE_MAX_QUESTIONS = "2";
    process.env.MCP_FAIR_USAGE_WINDOW_DAYS = "1";
    const user = id("u");
    expect(await checkMcpFairUsage(user, null, T0)).toBeNull();
    expect(await checkMcpFairUsage(user, null, T0)).toBeNull();
    const msg = await checkMcpFairUsage(user, null, T0);
    expect(msg).toContain("2 questions per 1 day");
    expect(await checkMcpFairUsage(user, null, T0 + DAY + 1)).toBeNull();
  });
});

describe("checkMcpIpBurst (all MCP HTTP requests)", () => {
  it("ignores unknown IPs (user caps still apply)", async () => {
    expect(await checkMcpIpBurst(null)).toBeNull();
  });

  it("keeps the built-in 60/min cap on self-hosted installs", async () => {
    const ip = id("ip");
    for (let i = 0; i < 60; i++) expect(await checkMcpIpBurst(ip)).toBeNull();
    const refused = await checkMcpIpBurst(ip);
    expect(refused?.message).toContain("60 per minute");
    expect(refused?.retryAfterSec).toBe(60);
  });

  it("applies the tighter showcase per-minute cap", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    process.env.SHOWCASE_MCP_IP_RPM = "3";
    const ip = id("ip");
    for (let i = 0; i < 3; i++) expect(await checkMcpIpBurst(ip)).toBeNull();
    expect((await checkMcpIpBurst(ip))?.message).toContain("3 per minute");
    // Other networks are unaffected.
    expect(await checkMcpIpBurst(id("ip"))).toBeNull();
  });

  it("applies the showcase hourly cap", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    process.env.SHOWCASE_MCP_IP_RPM = "0"; // minute cap falls back to built-in 60
    process.env.SHOWCASE_MCP_IP_HOURLY = "5";
    const ip = id("ip");
    for (let i = 0; i < 5; i++) expect(await checkMcpIpBurst(ip)).toBeNull();
    const refused = await checkMcpIpBurst(ip);
    expect(refused?.message).toContain("5 per hour");
    expect(refused?.retryAfterSec).toBe(3600);
  });
});
