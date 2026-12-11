/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import { CAT_COUNT, chipStyle, entityColor } from "./entity-colors";

describe("entityColor", () => {
  it("is deterministic and always lands in --cat-1..12", () => {
    const ids = ["acme", "globex", "initech", "umbrella", "stark-industries", "wayne_enterprises"];
    for (const id of ids) {
      const first = entityColor(id);
      expect(entityColor(id)).toBe(first); // stable across calls
      const match = first.match(/^var\(--cat-(\d+)\)$/);
      expect(match).not.toBeNull();
      const slot = Number(match?.[1]);
      expect(slot).toBeGreaterThanOrEqual(1);
      expect(slot).toBeLessThanOrEqual(CAT_COUNT);
    }
    // Dispersion sanity: distinct ids must not all collapse onto one slot.
    expect(new Set(ids.map((id) => entityColor(id))).size).toBeGreaterThan(1);
  });

  it("prefers an explicit stored color and derives the chip from the same identity", () => {
    expect(entityColor("acme", "var(--cat-3)")).toBe("var(--cat-3)");

    const color = entityColor("acme");
    const chip = chipStyle("acme");
    expect(chip.color).toBe(color);
    expect(chip.backgroundColor).toBe(`color-mix(in oklch, ${color} 12%, transparent)`);

    const explicitChip = chipStyle("acme", "var(--cat-7)");
    expect(explicitChip.color).toBe("var(--cat-7)");
    expect(explicitChip.backgroundColor).toBe("color-mix(in oklch, var(--cat-7) 12%, transparent)");
  });
});
