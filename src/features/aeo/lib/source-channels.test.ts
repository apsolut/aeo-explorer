import { describe, expect, it } from "vitest";

import { classifySourceHost, isProviderRedirect } from "./source-channels";

describe("classifySourceHost", () => {
  it("classifies known hosts including subdomains", () => {
    expect(classifySourceHost("g2.com")).toBe("review");
    expect(classifySourceHost("www.g2.com")).toBe("review");
    expect(classifySourceHost("uk.trustpilot.com")).toBe("review");
    expect(classifySourceHost("reddit.com")).toBe("forum");
    expect(classifySourceHost("techcrunch.com")).toBe("news");
    expect(classifySourceHost("github.com")).toBe("docs");
    expect(classifySourceHost("en.wikipedia.org")).toBe("docs");
    expect(classifySourceHost("medium.com")).toBe("blog");
    expect(classifySourceHost("youtube.com")).toBe("social");
  });

  it("does not suffix-match into lookalike hosts", () => {
    expect(classifySourceHost("notg2.com")).toBe("other");
    expect(classifySourceHost("fakereddit.com")).toBe("other");
  });

  it("treats blog.* subdomains of unknown hosts as blog", () => {
    expect(classifySourceHost("blog.acme.dev")).toBe("blog");
  });

  it("returns other for unknown and empty hosts", () => {
    expect(classifySourceHost("some-startup.io")).toBe("other");
    expect(classifySourceHost("")).toBe("other");
  });
});

describe("isProviderRedirect", () => {
  it("flags Vertex grounding redirects", () => {
    expect(
      isProviderRedirect("https://vertexaisearch.cloud.google.com/grounding-api-redirect/AbCd"),
    ).toBe(true);
  });

  it("flags google /url and bing /ck redirects but not their normal pages", () => {
    expect(isProviderRedirect("https://www.google.com/url?q=https://acme.com")).toBe(true);
    expect(isProviderRedirect("https://www.bing.com/ck/a?...")).toBe(true);
    expect(isProviderRedirect("https://www.google.com/search?q=acme")).toBe(false);
  });

  it("leaves real publisher URLs alone", () => {
    expect(isProviderRedirect("https://techcrunch.com/2026/01/01/acme")).toBe(false);
    expect(isProviderRedirect("not a url")).toBe(false);
  });
});
