import { describe, expect, it } from "vitest";
import { aggregateGapSources } from "./report-queries";

describe("aggregateGapSources", () => {
  it("groups URLs by host and excludes the owned domains", () => {
    const rows = [
      {
        responseText:
          "See https://www.example.com/older and [another page](https://example.com/second). Own: https://www.acme.test/about",
        model: "gpt-5",
        completedAt: 100,
      },
      {
        responseText: "Newest: https://example.com/newest plus https://docs.example.net/guide",
        model: "claude-sonnet",
        completedAt: 200,
      },
      {
        responseText: "The same URL is repeated: https://example.com/older",
        model: "gpt-5",
        completedAt: 150,
      },
    ];

    expect(aggregateGapSources(rows, new Set(["acme.test"]))).toEqual([
      {
        domain: "example.com",
        sampleUrl: "https://example.com/newest",
        count: 4,
        models: ["claude-sonnet", "gpt-5"],
        lastSeen: 200,
      },
      {
        domain: "docs.example.net",
        sampleUrl: "https://docs.example.net/guide",
        count: 1,
        models: ["claude-sonnet"],
        lastSeen: 200,
      },
    ]);
  });

  it("sorts by count, breaks ties by domain, and caps the result at 15", () => {
    const rows = Array.from({ length: 16 }, (_, index) => ({
      responseText: `https://source-${String(index).padStart(2, "0")}.example/page`,
      model: "test-model",
      completedAt: null,
    }));

    const result = aggregateGapSources(rows, new Set());

    expect(result).toHaveLength(15);
    expect(result[0]?.domain).toBe("source-00.example");
    expect(result[14]?.domain).toBe("source-14.example");
    expect(result.every((row) => row.lastSeen === null)).toBe(true);
  });
});
