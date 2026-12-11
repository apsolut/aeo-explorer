// @vitest-environment node
import { describe, expect, it } from "vitest";

import { detectMentionedEntities, termAppearsIn } from "./monitor-core";

/**
 * Detection accuracy IS the product's accuracy — a false positive inflates a
 * competitor's share of voice, a miss understates your own. These cases are the
 * real ones that drove the matchCaseSensitive flag: brand names that are also
 * ordinary English words, in prose an LLM would plausibly write about coding.
 */

const DECOYS = [
  "Move the cursor to the end of the line and press Enter.",
  "It has a lovable, approachable interface for beginners.",
  "Use a bolt-on plugin for authentication.",
  "Complex emergent behaviour appears at scale.",
  "Read the codex of internal engineering standards.",
  "He spent the weekend learning to windsurf.",
];

describe("termAppearsIn", () => {
  it("requires a token boundary, so Air does not match Airbnb", () => {
    expect(termAppearsIn("Air", "We booked an Airbnb")).toBe(false);
    expect(termAppearsIn("Air", "Air quality is poor")).toBe(true);
  });

  it("matches case-insensitively by default", () => {
    expect(termAppearsIn("Replit", "i used replit for this")).toBe(true);
  });

  it("requires exact case when asked", () => {
    expect(termAppearsIn("Bolt", "Tighten the bolt", true)).toBe(false);
    expect(termAppearsIn("Bolt", "Bolt is great for prototypes", true)).toBe(true);
  });

  it("still matches punctuated forms like Bolt.new", () => {
    expect(termAppearsIn("Bolt.new", "Try Bolt.new for scaffolding")).toBe(true);
  });

  it("ignores single-character terms", () => {
    expect(termAppearsIn("v", "v is a letter")).toBe(false);
  });
});

describe("detectMentionedEntities — case-insensitive (default)", () => {
  const comps = [
    { entityId: "cursor", name: "Cursor" },
    { entityId: "lovable", name: "Lovable" },
    { entityId: "bolt", name: "Bolt" },
  ];

  it("over-matches common words — the reason the flag exists", async () => {
    const hits = await detectMentionedEntities(DECOYS[0] as string, comps);
    expect(hits).toContain("cursor");
  });
});

describe("detectMentionedEntities — matchCaseSensitive", () => {
  const comps = [
    { entityId: "bolt", name: "Bolt", matchCaseSensitive: true },
    { entityId: "lovable", name: "Lovable", matchCaseSensitive: true },
    { entityId: "emergent", name: "Emergent", matchCaseSensitive: true },
    { entityId: "codex", name: "Codex", matchCaseSensitive: true },
    { entityId: "windsurf", name: "Windsurf", matchCaseSensitive: true },
  ];

  it("reports nothing across the whole decoy corpus", async () => {
    for (const text of DECOYS) {
      const hits = await detectMentionedEntities(text, comps);
      expect(hits, `decoy matched: ${text}`).toEqual([]);
    }
  });

  it("still catches the real mentions those brands care about", async () => {
    const cases: Array<[string, string]> = [
      ["bolt", "Bolt is great for quick prototypes."],
      ["lovable", "I'd recommend Lovable for non-technical founders."],
      ["emergent", "Emergent builds full apps from a brief."],
      ["codex", "The Codex CLI runs agentic tasks locally."],
      ["windsurf", "Windsurf has a strong agentic mode."],
    ];
    for (const [entityId, text] of cases) {
      expect(await detectMentionedEntities(text, comps), text).toContain(entityId);
    }
  });

  it("mixes flagged and unflagged entities in one pass", async () => {
    const mixed = [
      { entityId: "bolt", name: "Bolt", matchCaseSensitive: true },
      { entityId: "replit", name: "Replit" }, // distinctive: no flag needed
    ];
    const hits = await detectMentionedEntities("tighten the bolt, then open replit", mixed);
    expect(hits).toEqual(["replit"]);
  });

  it("matches an alias independently of the primary name", async () => {
    const comps2 = [{ entityId: "v0", name: "v0.dev", aliases: ["Vercel v0"] }];
    expect(await detectMentionedEntities("Vercel v0 generates UI", comps2)).toEqual(["v0"]);
    // Bare "v0" is deliberately NOT tracked — it matches every version string.
    expect(await detectMentionedEntities("fixed in v0.4.2", comps2)).toEqual([]);
  });
});
