import { describe, expect, it } from "vitest";

import { buildSourceMix } from "./source-mix";

describe("buildSourceMix", () => {
  it("groups citation totals and distinct domains by source channel", () => {
    const result = buildSourceMix([
      { domain: "g2.com", citations: 5 },
      { domain: "www.g2.com", citations: 2 },
      { domain: "reddit.com", citations: 3 },
      { domain: "example.com", citations: 1 },
    ]);

    expect(result.totalCitations).toBe(11);
    expect(result.slices).toEqual([
      {
        channel: "review",
        label: "Review sites",
        citations: 7,
        domains: 2,
        percent: 64,
        topDomain: "g2.com",
      },
      {
        channel: "forum",
        label: "Forums & Q&A",
        citations: 3,
        domains: 1,
        percent: 27,
        topDomain: "reddit.com",
      },
      {
        channel: "other",
        label: "Other",
        citations: 1,
        domains: 1,
        percent: 9,
        topDomain: "example.com",
      },
    ]);
  });

  it("uses largest-remainder rounding so displayed percentages total exactly 100", () => {
    const result = buildSourceMix([
      { domain: "medium.com", citations: 1 },
      { domain: "reddit.com", citations: 1 },
      { domain: "g2.com", citations: 1 },
    ]);

    expect(result.slices.map((slice) => slice.percent)).toEqual([34, 33, 33]);
    expect(result.slices.reduce((sum, slice) => sum + slice.percent, 0)).toBe(100);
  });

  it("excludes provider redirects and counts their domains", () => {
    const result = buildSourceMix([
      {
        domain: "vertexaisearch.cloud.google.com",
        citations: 20,
        sampleUrl: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc",
      },
      {
        domain: "google.com",
        citations: 10,
        sampleUrl: "https://www.google.com/url?q=https%3A%2F%2Fexample.com",
      },
      { domain: "reuters.com", citations: 4, sampleUrl: "https://reuters.com/story" },
    ]);

    expect(result.redirectDomains).toBe(2);
    expect(result.totalCitations).toBe(4);
    expect(result.slices).toEqual([
      {
        channel: "news",
        label: "News",
        citations: 4,
        domains: 1,
        percent: 100,
        topDomain: "reuters.com",
      },
    ]);
  });

  it("chooses the highest-citation domain and sorts ties by label", () => {
    const result = buildSourceMix([
      { domain: "medium.com", citations: 5 },
      { domain: "blog.example.com", citations: 2 },
      { domain: "reddit.com", citations: 7 },
      { domain: "stackoverflow.com", citations: 1 },
    ]);

    expect(result.slices.map((slice) => slice.label)).toEqual(["Forums & Q&A", "Blogs"]);
    expect(result.slices.map((slice) => slice.topDomain)).toEqual(["reddit.com", "medium.com"]);
  });

  it("returns an empty mix for empty input", () => {
    expect(buildSourceMix([])).toEqual({
      slices: [],
      totalCitations: 0,
      redirectDomains: 0,
    });
  });
});
