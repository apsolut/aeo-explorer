// @vitest-environment node

/**
 * Gallery completeness gate (design-system §9.3): every runtime export of the
 * master barrel must be registered in the /dev/visual gallery registry, and
 * the registry must not list names the barrel no longer exports. Type-only
 * exports carry no runtime value and are exempt by construction.
 */

import { describe, expect, it } from "vitest";
import { REGISTRY_NAMES } from "@/app/dev/visual/registry";
import * as barrel from "@/shared/components";

describe("gallery completeness (design-system §9.3)", () => {
  const barrelExports = Object.keys(barrel)
    .filter((name) => name !== "default")
    .sort();
  const registered = new Set(REGISTRY_NAMES);

  it("registers every master-barrel export in the /dev/visual gallery", () => {
    const missing = barrelExports.filter((name) => !registered.has(name));
    expect(
      missing,
      `Barrel exports missing from the gallery registry:\n  - ${missing.join(
        "\n  - ",
      )}\nAdd each to src/app/dev/visual/registry.ts and give it a demo in src/app/dev/visual/demos.tsx (§8.6: a shared component is not done without a gallery entry).`,
    ).toEqual([]);
  });

  it("has no stale registry entries", () => {
    const stale = REGISTRY_NAMES.filter((name) => !(name in barrel));
    expect(
      stale,
      `Registry names with no matching barrel export (remove or re-export):\n  - ${stale.join(
        "\n  - ",
      )}`,
    ).toEqual([]);
  });

  it("has no duplicate registry entries", () => {
    expect(REGISTRY_NAMES.length).toBe(registered.size);
  });
});
