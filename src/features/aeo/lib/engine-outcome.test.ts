import { describe, expect, it } from "vitest";

import {
  classifyProviderError,
  engineOutcome,
  failedRoute,
  isScoredAnswer,
  outcomeLabel,
  redactSecrets,
  sanitizeProviderError,
  simulatorOptIn,
  skippedRoute,
} from "./engine-outcome";

describe("engine outcome encoding", () => {
  it("classifies rows as answered, sample, failed or skipped", () => {
    expect(engineOutcome({ simulated: false, providerRoute: "openrouter" })).toBe("answered");
    expect(engineOutcome({ simulated: false, providerRoute: null })).toBe("answered");
    expect(engineOutcome({ simulated: true, providerRoute: null })).toBe("sample");
    expect(engineOutcome({ simulated: false, providerRoute: failedRoute("x") })).toBe("failed");
    expect(
      engineOutcome({ simulated: false, providerRoute: skippedRoute("no AI account key") }),
    ).toBe("skipped");
  });

  it("scores only real answers", () => {
    expect(isScoredAnswer({ simulated: false, providerRoute: "direct:openai" })).toBe(true);
    expect(isScoredAnswer({ simulated: true, providerRoute: null })).toBe(false);
    expect(isScoredAnswer({ simulated: false, providerRoute: failedRoute("x") })).toBe(false);
    expect(isScoredAnswer({ simulated: false, providerRoute: skippedRoute("x") })).toBe(false);
  });

  it("labels non-answers for the UI", () => {
    expect(outcomeLabel({ simulated: false, providerRoute: "openrouter" })).toBeNull();
    expect(outcomeLabel({ simulated: true, providerRoute: null })).toBe("Sample answer");
    expect(
      outcomeLabel({ simulated: false, providerRoute: failedRoute("API key invalid or expired") }),
    ).toBe("Engine failed: API key invalid or expired");
    expect(
      outcomeLabel({ simulated: false, providerRoute: skippedRoute("no AI account key") }),
    ).toBe("Skipped: no AI account key");
  });

  it("allows the simulator only with the explicit flag outside production", () => {
    expect(simulatorOptIn({ AEO_SIMULATOR_ENABLED: "true", NODE_ENV: "development" })).toBe(true);
    expect(simulatorOptIn({ AEO_SIMULATOR_ENABLED: "true", NODE_ENV: "production" })).toBe(false);
    expect(simulatorOptIn({ NODE_ENV: "development" })).toBe(false);
    expect(simulatorOptIn({ AEO_SIMULATOR_ENABLED: "1", NODE_ENV: "development" })).toBe(false);
  });
});

describe("provider error classification", () => {
  const withStatus = (status: number, message = "boom") =>
    Object.assign(new Error(message), { statusCode: status });

  it("maps HTTP 401/403 to an invalid or expired key", () => {
    expect(classifyProviderError(withStatus(401))).toBe("auth");
    expect(classifyProviderError(withStatus(403))).toBe("auth");
    expect(sanitizeProviderError(withStatus(401, "No auth credentials found"))).toMatch(
      /^API key invalid or expired \(HTTP 401/,
    );
  });

  it("maps 402 and credit/billing messages to out of credits", () => {
    expect(classifyProviderError(withStatus(402))).toBe("credits");
    expect(classifyProviderError(new Error("Insufficient credits on this account"))).toBe(
      "credits",
    );
    expect(sanitizeProviderError(withStatus(402))).toMatch(
      /^Out of credits or billing limit reached/,
    );
  });

  it("prefers credits over auth when a 403 says the quota is exhausted", () => {
    expect(classifyProviderError(withStatus(403, "You exceeded your current quota"))).toBe(
      "credits",
    );
  });

  it("maps 429 to rate limited", () => {
    expect(classifyProviderError(withStatus(429))).toBe("rate_limit");
    expect(sanitizeProviderError(withStatus(429))).toMatch(/^Rate limited by provider/);
  });

  it("maps 404 / model not found to model unavailable", () => {
    expect(classifyProviderError(withStatus(404))).toBe("model_unavailable");
    expect(classifyProviderError(new Error("No endpoints found for anthropic/claude-x"))).toBe(
      "model_unavailable",
    );
    expect(sanitizeProviderError(withStatus(404))).toMatch(/^Model unavailable/);
  });

  it("maps timeouts and network failures", () => {
    expect(
      classifyProviderError(Object.assign(new Error("connect ETIMEDOUT"), { code: "ETIMEDOUT" })),
    ).toBe("timeout");
    expect(classifyProviderError(new Error("fetch failed"))).toBe("timeout");
    expect(classifyProviderError(withStatus(504))).toBe("timeout");
    expect(sanitizeProviderError(new Error("fetch failed"))).toMatch(
      /^Provider request timed out \/ unreachable/,
    );
  });

  it("reads the status from nested AI SDK retry errors", () => {
    const inner = withStatus(401, "bad key");
    const retry = Object.assign(new Error("Failed after 3 attempts"), {
      lastError: inner,
      errors: [inner],
    });
    expect(classifyProviderError(retry)).toBe("auth");
    const wrapped = new Error("wrapped", { cause: withStatus(429) });
    expect(classifyProviderError(wrapped)).toBe("rate_limit");
  });

  it("falls back to unknown", () => {
    expect(classifyProviderError(new Error("something odd"))).toBe("unknown");
  });
});

describe("secret redaction", () => {
  it("removes common key shapes", () => {
    const samples = [
      "Bearer abcdef123456",
      "sk-proj-ABCDEFGHIJKLMNOP1234",
      "sk-or-v1-0123456789abcdef0123456789abcdef",
      "xai-ABCDEFGHIJKLMNOPQRST",
      "AIzaSyA-1234567890abcdefghijklmnopqrstuv",
      "key=mysecretvalue123",
    ];
    for (const s of samples) {
      const out = redactSecrets(`Invalid credentials: ${s}`);
      expect(out).not.toContain(s.split(/[ =]/).pop() as string);
    }
  });

  it("never leaks a key echoed by the provider into the stored reason", () => {
    const key = "sk-or-v1-deadbeefdeadbeefdeadbeefdeadbeefdeadbeef";
    const err = Object.assign(new Error(`Invalid API key ${key} provided`), { statusCode: 401 });
    const reason = sanitizeProviderError(err);
    expect(reason).not.toContain(key);
    expect(reason).toMatch(/^API key invalid or expired/);
    expect(reason.length).toBeLessThanOrEqual(200);
  });

  it("caps long details", () => {
    const reason = sanitizeProviderError(
      Object.assign(new Error("x ".repeat(400)), { statusCode: 500 }),
    );
    expect(reason.length).toBeLessThanOrEqual(200);
  });
});
