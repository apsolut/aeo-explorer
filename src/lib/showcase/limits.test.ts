import { describe, expect, it } from "vitest";
import {
  BUILT_IN_LIMITS,
  capRows,
  effectiveMcpRpm,
  effectiveQuestionCap,
  getShowcaseLimits,
  SHOWCASE_DEFAULTS,
} from "./limits";

describe("getShowcaseLimits", () => {
  it("is unlimited when unset or false (MIT self-host default)", () => {
    for (const src of [{}, { SHOWCASE_LIMITS_ENABLED: "false" }, { SHOWCASE_LIMITS_ENABLED: "" }]) {
      const l = getShowcaseLimits(src);
      expect(l.enabled).toBe(false);
      expect(l.mcpRpm).toBeNull();
      expect(l.mcpDailyLimit).toBeNull();
      expect(l.maxAnswersPerResponse).toBeNull();
      expect(l.maxQuestionsPerOrg).toBeNull();
      expect(l.dailyChecksLimit).toBeNull();
    }
  });

  it("ignores individual numbers while limits are disabled", () => {
    expect(getShowcaseLimits({ SHOWCASE_MCP_RPM: "2" }).mcpRpm).toBeNull();
  });

  it("applies sensible defaults when enabled", () => {
    const l = getShowcaseLimits({ SHOWCASE_LIMITS_ENABLED: "true" });
    expect(l).toEqual({ enabled: true, ...SHOWCASE_DEFAULTS });
  });

  it("honours overrides, 0 = cap off, and falls back on junk", () => {
    const l = getShowcaseLimits({
      SHOWCASE_LIMITS_ENABLED: "1",
      SHOWCASE_MCP_RPM: "5",
      SHOWCASE_MCP_DAILY_LIMIT: "0",
      SHOWCASE_MAX_ANSWERS_PER_RESPONSE: "abc",
      SHOWCASE_MAX_QUESTIONS_PER_ORG: "-3",
      SHOWCASE_DAILY_CHECKS_LIMIT: "7.9",
    });
    expect(l.mcpRpm).toBe(5);
    expect(l.mcpDailyLimit).toBeNull();
    expect(l.maxAnswersPerResponse).toBe(SHOWCASE_DEFAULTS.maxAnswersPerResponse);
    expect(l.maxQuestionsPerOrg).toBe(SHOWCASE_DEFAULTS.maxQuestionsPerOrg);
    expect(l.dailyChecksLimit).toBe(7);
  });
});

describe("effective caps", () => {
  const off = getShowcaseLimits({});
  const on = getShowcaseLimits({ SHOWCASE_LIMITS_ENABLED: "true" });

  it("MCP rpm never exceeds the built-in cap", () => {
    expect(effectiveMcpRpm(off)).toBe(BUILT_IN_LIMITS.mcpCallsPerMinute);
    expect(effectiveMcpRpm(on)).toBe(SHOWCASE_DEFAULTS.mcpRpm);
    expect(effectiveMcpRpm({ ...on, mcpRpm: 500 })).toBe(BUILT_IN_LIMITS.mcpCallsPerMinute);
  });

  it("question cap tightens only for non-protected orgs", () => {
    expect(effectiveQuestionCap(off)).toBe(25);
    expect(effectiveQuestionCap(on)).toBe(SHOWCASE_DEFAULTS.maxQuestionsPerOrg);
    expect(effectiveQuestionCap(on, true)).toBe(25);
    expect(effectiveQuestionCap({ ...on, maxQuestionsPerOrg: 100 })).toBe(25);
  });
});

describe("capRows", () => {
  it("passes lists through when uncapped or short", () => {
    expect(capRows([1, 2, 3], null)).toEqual({ rows: [1, 2, 3] });
    expect(capRows([1, 2, 3], 3)).toEqual({ rows: [1, 2, 3] });
  });

  it("truncates with a clear limit note", () => {
    const out = capRows([1, 2, 3, 4, 5], 2);
    expect(out.rows).toEqual([1, 2]);
    expect(out.limit).toMatchObject({ truncated: true, limit: 2, total: 5 });
    expect(out.limit?.note).toContain("first 2 of 5");
    expect(out.limit?.note).toContain("/managed");
    expect(out.limit?.note).toContain("Self-host");
  });
});
