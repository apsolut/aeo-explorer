import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The BYOK boundary for a public demo. The property that matters: no path lets
 * an unlisted workspace reach the platform's provider keys, and a
 * misconfiguration errs toward refusing rather than spending.
 */

const KEYS = { openrouterKey: "sk-or-abc" };

/**
 * The deployment holds a platform key unless `hasPlatformKey` says otherwise.
 * A boolean, not an optional string — passing `undefined` for a defaulted
 * parameter re-applies the default, which is exactly the trap this avoids.
 */
async function withProtected(value: string | undefined, hasPlatformKey = true) {
  vi.resetModules();
  vi.doMock("@/lib/config/env", () => ({
    env: {
      DEMO_PROTECTED_ORG_IDS: value,
      OPENROUTER_API_KEY: hasPlatformKey ? "sk-platform" : undefined,
    },
  }));
  return import("./demo-orgs");
}

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/lib/config/env");
});

describe("protected-org allowlist", () => {
  it("treats listed orgs as ours and everything else as a sandbox", async () => {
    const m = await withProtected("org-showcase, org-admin");
    expect(m.isProtectedOrg("org-showcase")).toBe(true);
    expect(m.isProtectedOrg("org-admin")).toBe(true);
    expect(m.isProtectedOrg("org-visitor")).toBe(false);
    expect(m.isDemoSandboxOrg("org-visitor")).toBe(true);
  });

  it("protects nothing when the allowlist is unset", async () => {
    // Fail safe: forgetting the env var can only cause refusals, never spend.
    const m = await withProtected(undefined);
    expect(m.isProtectedOrg("org-showcase")).toBe(false);
    expect(m.keyGateBlockedReason("org-showcase", null)).toMatch(/your own AI provider key/i);
  });

  it("ignores blank entries and surrounding whitespace", async () => {
    const m = await withProtected(" org-a , , org-b ");
    expect(m.protectedOrgIds()).toEqual(new Set(["org-a", "org-b"]));
  });
});

describe("keyGateBlockedReason", () => {
  it("lets a protected org run on the platform's keys", async () => {
    const m = await withProtected("org-showcase");
    expect(m.keyGateBlockedReason("org-showcase", null)).toBeNull();
  });

  it("blocks a sandbox that has no key of its own", async () => {
    const m = await withProtected("org-showcase");
    expect(m.keyGateBlockedReason("org-visitor", null)).toMatch(/Settings → AI Providers/);
  });

  it("lets a sandbox run once it supplies its own key", async () => {
    const m = await withProtected("org-showcase");
    expect(m.keyGateBlockedReason("org-visitor", KEYS)).toBeNull();
  });

  it("accepts any single provider key as BYOK", async () => {
    const m = await withProtected("");
    for (const key of [
      "openrouterKey",
      "openaiKey",
      "anthropicKey",
      "geminiKey",
      "perplexityKey",
      "xaiKey",
    ] as const) {
      expect(m.hasOrgProvidedKey({ [key]: "sk-test" })).toBe(true);
    }
    expect(m.hasOrgProvidedKey({})).toBe(false);
    expect(m.hasOrgProvidedKey(null)).toBe(false);
  });

  it("stays out of the way when the deployment holds no keys at all", async () => {
    // Local dev and CI: there is nothing to spend, so a run should reach the
    // labeled simulator rather than being refused for a missing key.
    const m = await withProtected("org-showcase", false);
    expect(m.platformHasEnvKeys()).toBe(false);
    expect(m.keyGateBlockedReason("org-visitor", null)).toBeNull();
  });
});
