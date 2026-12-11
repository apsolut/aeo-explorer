import { describe, expect, it } from "vitest";
import { engineName } from "./engine-names";

describe("engineName", () => {
  it("maps model ids to product names", () => {
    expect(engineName("perplexity-sonar")).toBe("Perplexity");
    expect(engineName("gpt-5.5")).toBe("ChatGPT");
    expect(engineName("claude-sonnet-4.6")).toBe("Claude");
    expect(engineName("gemini-3-pro")).toBe("Gemini");
    expect(engineName("grok-4")).toBe("Grok");
    expect(engineName("some-new-model")).toBe("Some New Model");
    expect(engineName(null)).toBe("Unknown engine");
  });
});
