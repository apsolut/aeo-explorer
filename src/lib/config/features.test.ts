import { afterEach, describe, expect, it } from "vitest";
import { askAiDisabledResponse } from "@/features/chat/disabled";
import { ASK_AI_DISABLED_MESSAGE, envFlag, isAskAiEnabled } from "./features";

describe("Ask AI feature flag (NEXT_PUBLIC_ENABLE_ASK_AI)", () => {
  const prev = process.env.NEXT_PUBLIC_ENABLE_ASK_AI;
  afterEach(() => {
    if (prev === undefined) delete process.env.NEXT_PUBLIC_ENABLE_ASK_AI;
    else process.env.NEXT_PUBLIC_ENABLE_ASK_AI = prev;
  });

  it("is disabled by default", () => {
    delete process.env.NEXT_PUBLIC_ENABLE_ASK_AI;
    expect(isAskAiEnabled()).toBe(false);
    expect(isAskAiEnabled(undefined)).toBe(false);
  });

  it("only enables on explicit truthy values", () => {
    for (const v of ["true", "TRUE", "1", "yes", " on "]) expect(isAskAiEnabled(v)).toBe(true);
    for (const v of ["", "false", "0", "no", "off", "enabled?"]) {
      expect(isAskAiEnabled(v)).toBe(false);
    }
    expect(envFlag(null)).toBe(false);
  });

  it("reads the env var at call time", () => {
    process.env.NEXT_PUBLIC_ENABLE_ASK_AI = "true";
    expect(isAskAiEnabled()).toBe(true);
    process.env.NEXT_PUBLIC_ENABLE_ASK_AI = "false";
    expect(isAskAiEnabled()).toBe(false);
  });

  it("disabled chat API answers 503 JSON pointing to MCP", async () => {
    const res = askAiDisabledResponse("northwind");
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toEqual({
      error: ASK_AI_DISABLED_MESSAGE,
      code: "ask_ai_disabled",
      mcp: "/app/northwind/mcp",
    });
    expect(body.error).toContain("NEXT_PUBLIC_ENABLE_ASK_AI=true");
  });
});
