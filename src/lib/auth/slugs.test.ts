import { describe, expect, it } from "vitest";
import { personalOrgName, slugify, uniqueSlug } from "./slugs";

describe("slugify", () => {
  it("kebab-cases and lowercases", () => {
    expect(slugify("Ada's Workspace")).toBe("adas-workspace");
    expect(slugify("  Brand   Intel  ")).toBe("brand-intel");
  });

  it("strips diacritics and symbols", () => {
    expect(slugify("Café & Crème")).toBe("cafe-creme");
  });

  it("never returns empty", () => {
    expect(slugify("!!!")).toBe("workspace");
  });
});

describe("uniqueSlug", () => {
  it("returns the base when free", async () => {
    expect(await uniqueSlug("Ada's Workspace", async () => false)).toBe("adas-workspace");
  });

  it("suffixes -2, -3 ... when taken", async () => {
    const taken = new Set(["adas-workspace", "adas-workspace-2"]);
    expect(await uniqueSlug("Ada's Workspace", async (c) => taken.has(c))).toBe("adas-workspace-3");
  });

  it("falls back to a random suffix when exhausted", async () => {
    const slug = await uniqueSlug("x", async () => true, 3);
    expect(slug).toMatch(/^x-[a-z0-9]{6}$/);
  });
});

describe("personalOrgName", () => {
  it("uses the first name", () => {
    expect(personalOrgName("Ada Lovelace")).toBe("Ada's workspace");
  });

  it("falls back without a name", () => {
    expect(personalOrgName("")).toBe("My workspace");
    expect(personalOrgName(undefined)).toBe("My workspace");
  });
});
