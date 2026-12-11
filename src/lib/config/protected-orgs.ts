import { env } from "@/lib/config/env";

/**
 * Which workspaces are the operator's own.
 *
 * Lives in lib/ rather than features/ because both the AEO feature (BYOK gate,
 * nightly reset) and the platform spend gate need it, and lib must not import
 * features. features/aeo/lib/demo-orgs re-exports it so existing callers keep
 * one import site.
 *
 * Fails safe: with the env var unset nothing is protected, so every workspace
 * must bring its own key and gets the visitor budget. A misconfiguration can
 * only cause refusals, never unexpected spend.
 */

/** Org IDs listed in DEMO_PROTECTED_ORG_IDS, trimmed and de-duplicated. */
export function protectedOrgIds(): Set<string> {
  return new Set(
    (env.DEMO_PROTECTED_ORG_IDS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

/**
 * True for the showcase/admin workspaces: they may spend the platform's own
 * provider keys, are never wiped by the nightly reset, and get the operator
 * budget rather than the much tighter visitor one.
 */
export function isProtectedOrg(orgId: string): boolean {
  return protectedOrgIds().has(orgId);
}
