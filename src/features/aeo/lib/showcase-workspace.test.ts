import { describe, expect, it } from "vitest";
import { pickShowcaseWorkspace } from "./showcase-workspace";

const orgs = [
  { id: "org-own", slug: "my-brand", name: "My brand" },
  { id: "org-showcase", slug: "vibe-engineering", name: "Vibe Engineering" },
];

describe("pickShowcaseWorkspace", () => {
  it("returns the showcase the user belongs to, with its real slug", () => {
    expect(
      pickShowcaseWorkspace({ showcaseOrgId: "org-showcase", currentOrgId: "org-own", orgs }),
    ).toEqual({
      slug: "vibe-engineering",
      name: "Vibe Engineering",
      href: "/app/vibe-engineering",
    });
  });

  it("returns null on self-hosted installs without a showcase", () => {
    expect(pickShowcaseWorkspace({ showcaseOrgId: undefined, currentOrgId: "org-own", orgs })).toBe(
      null,
    );
    expect(pickShowcaseWorkspace({ showcaseOrgId: "  ", currentOrgId: "org-own", orgs })).toBe(
      null,
    );
  });

  it("returns null while the user is already inside the showcase", () => {
    expect(
      pickShowcaseWorkspace({ showcaseOrgId: "org-showcase", currentOrgId: "org-showcase", orgs }),
    ).toBe(null);
  });

  it("returns null when the user is not a member of the showcase (it would 404)", () => {
    expect(
      pickShowcaseWorkspace({
        showcaseOrgId: "org-showcase",
        currentOrgId: "org-own",
        orgs: orgs.slice(0, 1),
      }),
    ).toBe(null);
  });
});
