// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { checkDailyChecks, checkMcpQuota } from "./enforce";

const KEYS = [
  "SHOWCASE_LIMITS_ENABLED",
  "SHOWCASE_MCP_RPM",
  "SHOWCASE_MCP_DAILY_LIMIT",
  "SHOWCASE_DAILY_CHECKS_LIMIT",
] as const;

let saved: Record<string, string | undefined> = {};
let n = 0;
const uid = (p: string) => `${p}-${Date.now()}-${n++}`;

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("rateLimit cost (weighted fixed window, in-memory fallback)", () => {
  it("consumes `cost` units and refuses calls that would exceed the limit", async () => {
    const key = uid("cost");
    const opts = { limit: 5, windowMs: 60_000 };
    expect(await rateLimit(key, { ...opts, cost: 3 })).toBe(true);
    expect(await rateLimit(key, { ...opts, cost: 3 })).toBe(false); // 3+3 > 5, not consumed
    expect(await rateLimit(key, { ...opts, cost: 2 })).toBe(true); // 5/5
    expect(await rateLimit(key, opts)).toBe(false);
    expect(await rateLimit(uid("big"), { ...opts, cost: 6 })).toBe(false);
  });
});

describe("checkMcpQuota", () => {
  it("keeps the built-in 20/min cap when showcase limits are off", async () => {
    const user = uid("u");
    for (let i = 0; i < 20; i++) expect(await checkMcpQuota(user)).toBeNull();
    expect(await checkMcpQuota(user)).toMatch(/Rate limit/);
  });

  it("applies the showcase per-minute cap with a friendly message", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    process.env.SHOWCASE_MCP_RPM = "3";
    const user = uid("u");
    for (let i = 0; i < 3; i++) expect(await checkMcpQuota(user)).toBeNull();
    const msg = await checkMcpQuota(user);
    expect(msg).toContain("3 MCP calls per minute");
    expect(msg).toContain("/managed");
  });

  it("applies the showcase daily cap", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    process.env.SHOWCASE_MCP_DAILY_LIMIT = "2";
    const user = uid("u");
    expect(await checkMcpQuota(user)).toBeNull();
    expect(await checkMcpQuota(user)).toBeNull();
    expect(await checkMcpQuota(user)).toContain("2 MCP calls per day");
  });
});

describe("checkDailyChecks", () => {
  it("is a no-op when showcase limits are off", async () => {
    const org = uid("org");
    for (let i = 0; i < 50; i++) expect(await checkDailyChecks(org, 25)).toBeNull();
  });

  it("caps question checks per workspace per day, weighted by questions", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    process.env.SHOWCASE_DAILY_CHECKS_LIMIT = "5";
    const org = uid("org");
    expect(await checkDailyChecks(org, 4)).toBeNull();
    expect(await checkDailyChecks(org, 2)).toContain("would check 2 questions");
    expect(await checkDailyChecks(org, 1)).toBeNull();
    const msg = await checkDailyChecks(org, 1);
    expect(msg).toContain("5 checks per workspace");
    expect(msg).toContain("Self-host");
  });

  it("exempts protected (operator) workspaces", async () => {
    process.env.SHOWCASE_LIMITS_ENABLED = "true";
    process.env.SHOWCASE_DAILY_CHECKS_LIMIT = "1";
    const org = uid("org");
    for (let i = 0; i < 5; i++) expect(await checkDailyChecks(org, 3, true)).toBeNull();
  });
});
