import { afterEach, describe, expect, it, vi } from "vitest";

const protectedIds = vi.hoisted(() => ({ value: new Set<string>() }));
vi.mock("@/lib/config/protected-orgs", () => ({
  isProtectedOrg: (id: string) => protectedIds.value.has(id),
}));

import { workspaceCapabilities } from "./capabilities";

afterEach(() => {
  protectedIds.value = new Set();
});

describe("workspaceCapabilities", () => {
  it("a member of the showcase workspace is read-only", () => {
    protectedIds.value = new Set(["showcase"]);
    expect(workspaceCapabilities({ org: { id: "showcase" }, member: { role: "member" } })).toEqual({
      canRun: false,
      readOnlyShowcase: true,
    });
  });

  it("owners and admins can run, including in the showcase", () => {
    protectedIds.value = new Set(["showcase"]);
    for (const role of ["owner", "admin"] as const) {
      expect(workspaceCapabilities({ org: { id: "showcase" }, member: { role } })).toEqual({
        canRun: true,
        readOnlyShowcase: false,
      });
    }
  });

  it("a plain member of an ordinary workspace cannot run but is not flagged as showcase", () => {
    expect(workspaceCapabilities({ org: { id: "own" }, member: { role: "member" } })).toEqual({
      canRun: false,
      readOnlyShowcase: false,
    });
  });
});
