// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

const evalMock = vi.fn();
vi.mock("@upstash/redis", () => ({
  Redis: { fromEnv: () => ({ eval: evalMock }) },
}));

const base = { UPSTASH_REDIS_REST_URL: "https://redis.test", UPSTASH_REDIS_REST_TOKEN: "t" };

async function load(envOverrides: Record<string, string | undefined>) {
  vi.resetModules();
  vi.doMock("@/lib/config/env", () => ({ env: envOverrides }));
  return import("./fair-usage-store");
}

afterEach(() => {
  evalMock.mockReset();
  vi.unstubAllEnvs();
});

describe("fairUsageHit (Upstash backend)", () => {
  it("sends one atomic Lua call with block+count keys for every subject", async () => {
    evalMock.mockResolvedValue([1, 2]);
    const { fairUsageHit, FAIR_USAGE_LUA } = await load(base);
    const res = await fairUsageHit(["user:u1", "ip:abc"], {
      maxQuestions: 4,
      windowMs: 604_800_000,
      now: 1000,
    });
    expect(res).toEqual({ allowed: true, used: 2 });
    expect(evalMock).toHaveBeenCalledTimes(1);
    const [script, keys, args] = evalMock.mock.calls[0] ?? [];
    expect(script).toBe(FAIR_USAGE_LUA);
    expect(keys).toEqual([
      "apsolut:mcpfu:block:user:u1",
      "apsolut:mcpfu:count:user:u1",
      "apsolut:mcpfu:block:ip:abc",
      "apsolut:mcpfu:count:ip:abc",
    ]);
    expect(args).toEqual(["4", "604800000", "1000"]);
  });

  it("maps a refusal to the reset time", async () => {
    evalMock.mockResolvedValue([0, 1_700_000_000_000]);
    const { fairUsageHit } = await load(base);
    expect(await fairUsageHit(["user:u1"], { maxQuestions: 4, windowMs: 1 })).toEqual({
      allowed: false,
      resetAt: 1_700_000_000_000,
    });
  });

  it("fails closed in production when Upstash errors or is not configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    evalMock.mockRejectedValue(new Error("boom"));
    const withRedis = await load(base);
    await expect(
      withRedis.fairUsageHit(["user:u1"], { maxQuestions: 4, windowMs: 1 }),
    ).rejects.toThrow(/unavailable in production/);
    const without = await load({});
    await expect(
      without.fairUsageHit(["user:u1"], { maxQuestions: 4, windowMs: 1 }),
    ).rejects.toThrow(/misconfigured in production/);
  });

  it("falls back to memory outside production", async () => {
    const { fairUsageHit } = await load({});
    const p = { maxQuestions: 1, windowMs: 1000, now: 5 };
    expect((await fairUsageHit(["user:solo"], p)).allowed).toBe(true);
    expect((await fairUsageHit(["user:solo"], p)).allowed).toBe(false);
  });
});
