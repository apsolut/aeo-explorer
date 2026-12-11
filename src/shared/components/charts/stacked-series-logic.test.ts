/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import { computeStackOrder, OTHER_KEY, prepareStack } from "./stacked-series-logic";

const entities = (ids: string[]) => ids.map((id) => ({ id, label: id.toUpperCase() }));

describe("computeStackOrder", () => {
  it("orders by average over the whole range (desc), never per bucket, ties stable", () => {
    const data = [
      // Per-bucket winners flip (b then a); the order must come from the range average.
      { date: "2026-01-01", a: 1, b: 10, c: 5, d: 5 },
      { date: "2026-01-02", a: 9, b: 2, c: 5, d: 5 },
    ];
    const order = computeStackOrder(data, entities(["a", "b", "c", "d"]));
    // Averages: b=6, a=5, c=5, d=5 — ties keep the caller's order (a before c before d).
    expect(order.map((e) => e.id)).toEqual(["b", "a", "c", "d"]);
  });
});

describe("prepareStack", () => {
  it("passes through up to 8 entities without an Other band", () => {
    const result = prepareStack([{ date: "2026-01-01", a: 2, b: 1 }], entities(["a", "b"]));
    expect(result.hasOther).toBe(false);
    expect(result.series.map((e) => e.id)).toEqual(["a", "b"]);
    expect(result.data[0]).not.toHaveProperty(OTHER_KEY);
  });

  it("aggregates the smallest entities beyond 8 into one Other band per bucket", () => {
    const ids = Array.from({ length: 10 }, (_, i) => `e${i + 1}`); // values 1..10
    const row = (date: string) =>
      Object.fromEntries([["date", date], ...ids.map((id, i) => [id, i + 1])]);
    const result = prepareStack([row("2026-01-01"), row("2026-01-02")], entities(ids));

    expect(result.hasOther).toBe(true);
    // Top 8 by average, largest first; e1 + e2 (the smallest) fold into Other.
    expect(result.series.map((e) => e.id)).toEqual([
      "e10",
      "e9",
      "e8",
      "e7",
      "e6",
      "e5",
      "e4",
      "e3",
    ]);
    for (const bucket of result.data) {
      expect(bucket[OTHER_KEY]).toBe(1 + 2);
    }
  });
});
