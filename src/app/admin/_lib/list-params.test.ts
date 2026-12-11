import { describe, expect, it } from "vitest";
import {
  adminHref,
  clampPage,
  pageCount,
  pageRange,
  parseJobPageSize,
  parseJobTypeParam,
  parsePageParam,
  parseSearchParam,
  parseUserFilter,
  parseWorkspaceFilter,
} from "./list-params";

describe("platform list param parsing", () => {
  it("parses valid 1-based pages", () => {
    expect(parsePageParam("1")).toBe(1);
    expect(parsePageParam("7")).toBe(7);
    expect(parsePageParam(" 3 ")).toBe(3);
    expect(parsePageParam(["4", "9"])).toBe(4);
  });

  it("falls back to page 1 for missing or junk values", () => {
    for (const v of [undefined, "", "0", "-2", "abc", "2abc", "1.5", "NaN", "Infinity", "1e3"]) {
      expect(parsePageParam(v)).toBe(1);
    }
  });

  it("caps absurdly large page numbers", () => {
    expect(parsePageParam("999999999999")).toBe(100_000);
  });

  it("clamps a requested page into the valid range", () => {
    expect(clampPage(5, 42, 20)).toBe(3); // 42 rows / 20 = 3 pages
    expect(clampPage(0, 42, 20)).toBe(1);
    expect(clampPage(2, 0, 20)).toBe(1); // empty list
    expect(clampPage(3, 40, 20)).toBe(2); // last page deleted → previous page
    expect(clampPage(Number.NaN, 40, 20)).toBe(1);
  });

  it("computes page counts and Showing X–Y ranges", () => {
    expect(pageCount(0, 25)).toBe(1);
    expect(pageCount(51, 25)).toBe(3);
    expect(pageRange(1, 25, 0)).toEqual({ from: 0, to: 0 });
    expect(pageRange(1, 25, 60)).toEqual({ from: 1, to: 25 });
    expect(pageRange(3, 25, 60)).toEqual({ from: 51, to: 60 });
  });

  it("accepts only 25 / 50 / 100 as jobs page size", () => {
    expect(parseJobPageSize("50")).toBe(50);
    expect(parseJobPageSize("100")).toBe(100);
    expect(parseJobPageSize("10")).toBe(25);
    expect(parseJobPageSize("junk")).toBe(25);
    expect(parseJobPageSize(undefined)).toBe(25);
  });

  it("sanitizes the job type filter and caps search text", () => {
    expect(parseJobTypeParam("aeo.scan")).toBe("aeo.scan");
    expect(parseJobTypeParam("user.hard-delete")).toBe("user.hard-delete");
    expect(parseJobTypeParam("bad type;")).toBe("");
    expect(parseJobTypeParam("x".repeat(101))).toBe("");
    expect(parseSearchParam("  hello ")).toBe("hello");
    expect(parseSearchParam("y".repeat(150))).toHaveLength(100);
  });

  it("parses directory filters defensively", () => {
    expect(parseUserFilter("admins")).toBe("admins");
    expect(parseUserFilter("unverified")).toBe("unverified");
    expect(parseUserFilter("root")).toBe("all");
    expect(parseWorkspaceFilter("protected")).toBe("protected");
    expect(parseWorkspaceFilter("empty")).toBe("empty");
    expect(parseWorkspaceFilter(["members"])).toBe("members");
    expect(parseWorkspaceFilter(undefined)).toBe("all");
  });

  it("builds short admin hrefs that keep active filters", () => {
    expect(adminHref({ tab: "jobs", status: "dead", type: "", q: "boom", page: 1, size: 25 })).toBe(
      "/admin?tab=jobs&status=dead&q=boom",
    );
    expect(adminHref({ tab: "jobs", page: 3, size: 50 })).toBe("/admin?tab=jobs&page=3&size=50");
    expect(adminHref({ tab: "directory", oq: "a b", opage: 2, upage: 1 })).toBe(
      "/admin?tab=directory&oq=a+b&opage=2",
    );
    expect(adminHref({})).toBe("/admin");
  });
});
