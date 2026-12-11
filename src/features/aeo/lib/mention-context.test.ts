import { describe, expect, it } from "vitest";

import {
  contextSnippet,
  type EntityTerms,
  entityTermsOf,
  findMentions,
  mentionStats,
  segmentByMentions,
} from "./mention-context";

const acme: EntityTerms = { entityId: "acme", terms: ["Acme", "Acme Corp"], isOwned: true };
const rival: EntityTerms = { entityId: "rival", terms: ["Rivalize"] };

describe("findMentions", () => {
  it("finds every occurrence with real offsets, sorted by position", () => {
    const text = "Acme leads. Rivalize follows, but Acme stays ahead.";
    const ms = findMentions(text, [acme, rival]);
    expect(ms.map((m) => [m.entityId, m.index])).toEqual([
      ["acme", 0],
      ["rival", 12],
      ["acme", 34],
    ]);
  });

  it("keeps the boundary rule from termAppearsIn — 'Air' never matches inside 'Airbnb'", () => {
    expect(findMentions("Airbnb is popular", [{ entityId: "air", terms: ["Air"] }])).toEqual([]);
  });

  it("prefers the longest term on overlap so the full name is highlighted", () => {
    const ms = findMentions("Try Acme Corp today", [acme]);
    expect(ms).toHaveLength(1);
    expect(ms[0]?.term).toBe("Acme Corp");
  });

  it("respects matchCaseSensitive — 'bolt' in prose is not the brand Bolt", () => {
    const bolt: EntityTerms = { entityId: "bolt", terms: ["Bolt"], matchCaseSensitive: true };
    expect(findMentions("tighten every bolt on the frame", [bolt])).toEqual([]);
    expect(findMentions("Bolt scaffolds apps fast", [bolt])).toHaveLength(1);
  });

  it("ignores sub-2-char terms (same trivial-match guard as detect)", () => {
    expect(findMentions("A is a letter", [{ entityId: "a", terms: ["A"] }])).toEqual([]);
  });
});

describe("mentionStats", () => {
  it("ranks entities by order of first appearance and counts repeats", () => {
    const text = "Rivalize first. Then Acme, and Acme again at the end.";
    const stats = mentionStats(text, [acme, rival]);
    expect(stats.map((s) => [s.entityId, s.rank, s.count])).toEqual([
      ["rival", 1, 1],
      ["acme", 2, 2],
    ]);
    expect(stats[0]?.positionPct).toBe(0);
  });

  it("returns [] when nothing matched", () => {
    expect(mentionStats("nobody named here", [acme])).toEqual([]);
  });
});

describe("contextSnippet", () => {
  it("centres the window on the first mention with ellipses on cut edges", () => {
    const pad = "lorem ipsum dolor sit amet ".repeat(20);
    const text = `${pad}Acme is the pick for most teams. ${pad}`;
    const snip = contextSnippet(text, [acme], 60);
    expect(snip).toContain("Acme is the pick");
    expect(snip.startsWith("…")).toBe(true);
    expect(snip.endsWith("…")).toBe(true);
    expect(snip.length).toBeLessThan(200);
  });

  it("returns the whole text untouched when it already fits", () => {
    expect(contextSnippet("Acme wins.", [acme])).toBe("Acme wins.");
  });

  it("falls back to the leading window when nothing matched", () => {
    const long = "x".repeat(50) + " tail ".repeat(200);
    const snip = contextSnippet(long, [acme], 100);
    expect(snip.endsWith("…")).toBe(true);
    expect(snip.length).toBeLessThanOrEqual(201);
  });

  it("returns empty for empty text", () => {
    expect(contextSnippet("", [acme])).toBe("");
  });
});

describe("segmentByMentions", () => {
  it("splits losslessly into plain and match segments", () => {
    const text = "Use Acme or Rivalize.";
    const segs = segmentByMentions(text, [acme, rival]);
    expect(segs.map((s) => s.text).join("")).toBe(text);
    expect(segs.filter((s) => s.match).map((s) => s.text)).toEqual(["Acme", "Rivalize"]);
  });

  it("returns one plain segment when nothing matches", () => {
    const segs = segmentByMentions("no brands here", [acme]);
    expect(segs).toEqual([{ text: "no brands here" }]);
  });
});

describe("entityTermsOf", () => {
  it("maps competitor rows, dropping empty aliases", () => {
    const terms = entityTermsOf([
      {
        entityId: "acme",
        name: "Acme",
        aliases: ["Acme Corp", ""],
        matchCaseSensitive: false,
        isOwned: true,
      },
    ]);
    expect(terms).toEqual([
      { entityId: "acme", terms: ["Acme", "Acme Corp"], matchCaseSensitive: false, isOwned: true },
    ]);
  });
});
