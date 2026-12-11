import { describe, expect, it } from "vitest";
import { buildCoverageReceipt } from "./coverage";

const base = {
  days: 30,
  runs: 12,
  questionsChecked: 4,
  activeQuestions: 4,
  lastCheckAt: 1_800_000_000,
  engines: [
    { model: "gpt", answers: 12, simulated: 0 },
    { model: "claude", answers: 20, simulated: 0 },
  ],
  citations: 10,
  citationsWithUrl: 10,
};

describe("buildCoverageReceipt", () => {
  it("sums answers, sorts engines and reports no gaps when complete", () => {
    const r = buildCoverageReceipt(base);
    expect(r.answers).toBe(32);
    expect(r.engines.map((e) => e.model)).toEqual(["claude", "gpt"]);
    expect(r.urlCoveragePct).toBe(100);
    expect(r.gaps).toEqual([]);
  });

  it("states URL, unchecked-question and simulated gaps plainly", () => {
    const r = buildCoverageReceipt({
      ...base,
      activeQuestions: 6,
      citations: 8377,
      citationsWithUrl: 3,
      engines: [{ model: "gpt", answers: 10, simulated: 4 }],
    });
    expect(r.urlCoveragePct).toBe(0);
    expect(r.gaps).toContain(
      "8374 of 8377 citations have no source URL, so source lists are incomplete.",
    );
    expect(r.gaps).toContain("2 of 6 active questions were not checked in this window.");
    expect(r.gaps).toContain("4 of 10 answers are simulated, not from a live AI engine.");
  });

  it("never invents coverage when there is no data", () => {
    const r = buildCoverageReceipt({
      ...base,
      runs: 0,
      questionsChecked: 0,
      engines: [],
      citations: 0,
      citationsWithUrl: 0,
      lastCheckAt: null,
    });
    expect(r.urlCoveragePct).toBeNull();
    expect(r.answers).toBe(0);
    expect(r.gaps).toEqual(["No checks ran in the last 30 days."]);
  });
});
