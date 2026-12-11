// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

const redirectMock = vi.hoisted(() =>
  vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
);
vi.mock("next/navigation", () => ({ redirect: redirectMock, notFound: vi.fn() }));

describe("legacy admin URLs", () => {
  it("/admin/jobs redirects to the Jobs tab", async () => {
    const { default: JobsRedirect } = await import("./jobs/page");
    expect(() => JobsRedirect()).toThrow("NEXT_REDIRECT:/admin?tab=jobs");
  });

  it("/admin/directory redirects to the Directory tab", async () => {
    const { default: DirectoryRedirect } = await import("./directory/page");
    expect(() => DirectoryRedirect()).toThrow("NEXT_REDIRECT:/admin?tab=directory");
  });

  it("parses the tab param defensively", async () => {
    const { parsePlatformTab } = await import("./_lib/tabs");
    expect(parsePlatformTab("jobs")).toBe("jobs");
    expect(parsePlatformTab("directory")).toBe("directory");
    expect(parsePlatformTab("nonsense")).toBe("overview");
    expect(parsePlatformTab(undefined)).toBe("overview");
    expect(parsePlatformTab(["jobs", "directory"])).toBe("jobs");
  });
});
