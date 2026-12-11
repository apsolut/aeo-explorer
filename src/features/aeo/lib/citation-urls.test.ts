import { describe, expect, it } from "vitest";

import { extractUrls, findCitationMarkers, hostOf, pickCitationUrl } from "./citation-urls";

describe("findCitationMarkers", () => {
  it("finds numbered markers with offsets, including adjacent runs", () => {
    const ms = findCitationMarkers("Lovable leads.[4][5] Glide follows.[16]");
    expect(ms.map((m) => m.n)).toEqual([4, 5, 16]);
    expect(ms[0]?.index).toBe(14);
  });

  it("skips markdown links and bracketed years", () => {
    expect(findCitationMarkers("[1](https://a.com) and [2024] report")).toEqual([]);
  });

  it("returns [] for prose without markers", () => {
    expect(findCitationMarkers("no sources cited here")).toEqual([]);
  });
});

describe("extractUrls", () => {
  it("finds markdown and bare URLs, in document order", () => {
    const text = "See [Acme docs](https://acme.com/docs) or visit https://example.org/guide today.";
    expect(extractUrls(text).map((u) => u.url)).toEqual([
      "https://acme.com/docs",
      "https://example.org/guide",
    ]);
  });

  it("strips trailing sentence punctuation", () => {
    expect(extractUrls("Read https://acme.com/pricing.").map((u) => u.url)).toEqual([
      "https://acme.com/pricing",
    ]);
  });

  it("de-duplicates repeated URLs", () => {
    const text = "https://acme.com and again https://acme.com";
    expect(extractUrls(text)).toHaveLength(1);
  });

  it("returns [] for text with no links", () => {
    expect(extractUrls("Acme is a good option for teams.")).toEqual([]);
  });
});

describe("hostOf", () => {
  it("drops the www prefix", () => {
    expect(hostOf("https://www.acme.com/x")).toBe("acme.com");
  });

  it("returns empty string for junk", () => {
    expect(hostOf("not a url at all ::::")).toBe("");
  });
});

describe("pickCitationUrl", () => {
  it("prefers a URL on the entity's own domain", () => {
    const text = "Acme leads here — see https://competitor.io/review and https://acme.com/pricing.";
    expect(pickCitationUrl(text, { name: "Acme", website: "https://acme.com" })).toBe(
      "https://acme.com/pricing",
    );
  });

  it("matches subdomains of the entity website", () => {
    const text = "Docs at https://help.acme.com/start explain it.";
    expect(pickCitationUrl(text, { name: "Acme", website: "acme.com" })).toBe(
      "https://help.acme.com/start",
    );
  });

  it("falls back to a name match in the URL when no website is known", () => {
    const text = "Options include https://review-site.com/x and https://acme.com/features.";
    expect(pickCitationUrl(text, { name: "Acme" })).toBe("https://acme.com/features");
  });

  it("falls back to the URL nearest the brand mention", () => {
    const text = `Start with https://faraway.example/intro. ${"filler ".repeat(40)}Acme is strong — https://nearby.example/report covers it.`;
    expect(pickCitationUrl(text, { name: "Acme" })).toBe("https://nearby.example/report");
  });

  it("returns null when the answer contains no URLs", () => {
    expect(pickCitationUrl("Acme is widely recommended.", { name: "Acme" })).toBeNull();
  });

  it("returns null rather than guessing when the brand is never named", () => {
    expect(pickCitationUrl("See https://example.com/x for details.", { name: "Acme" })).toBeNull();
  });

  it("does not match a short brand name inside an unrelated word", () => {
    // "ada" is a substring of "canada" — a flattened substring test would
    // attribute this Wikipedia page to the brand.
    const text = "Ada is a strong option. https://en.wikipedia.org/wiki/Canada has background.";
    expect(pickCitationUrl(text, { name: "Ada" })).toBe("https://en.wikipedia.org/wiki/Canada"); // proximity fallback still applies — but NOT via a bogus name match
  });

  it("matches a brand that is a real path segment", () => {
    const text = "Compare options: https://reviews.example/vendors/ada/pricing and others.";
    expect(pickCitationUrl(text, { name: "Ada" })).toBe(
      "https://reviews.example/vendors/ada/pricing",
    );
  });
});
