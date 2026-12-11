import { env } from "@/lib/config/env";
import { isProtectedOrg } from "@/lib/config/protected-orgs";

/**
 * Which workspaces are "ours" and which are demo sandboxes.
 *
 * One predicate, two consumers — the BYOK gate and the nightly reset. Keeping
 * them on the same source of truth is deliberate: if they ever disagreed, the
 * result is either the showcase getting wiped or sandboxes quietly spending the
 * platform's money. Both failure modes are worse than the coupling.
 *
 * Derived from an env allowlist rather than a schema column so there is no
 * migration to forget, and so the answer is identical in every process.
 */

// The predicate itself lives in lib/config/protected-orgs so the platform spend
// gate can use it too — lib must not import features.
export { isProtectedOrg, protectedOrgIds } from "@/lib/config/protected-orgs";

/** The inverse — a workspace subject to BYOK-only and the nightly wipe. */
export function isDemoSandboxOrg(orgId: string): boolean {
  return !isProtectedOrg(orgId);
}

/** Whether any per-org BYOK credential is present on the config row. */
export function hasOrgProvidedKey(
  cfg: {
    openrouterKey?: string | null;
    openaiKey?: string | null;
    anthropicKey?: string | null;
    geminiKey?: string | null;
    perplexityKey?: string | null;
    xaiKey?: string | null;
  } | null,
): boolean {
  if (!cfg) return false;
  return Boolean(
    cfg.openrouterKey ||
      cfg.openaiKey ||
      cfg.anthropicKey ||
      cfg.geminiKey ||
      cfg.perplexityKey ||
      cfg.xaiKey,
  );
}

/**
 * Why a run must not proceed on key grounds, or null if it may.
 *
 * A sandbox with no key of its own is refused outright rather than quietly
 * falling through to the simulator: the user asked for a real check, and
 * filling their workspace with sample rows they didn't ask for is a worse
 * answer than telling them what's missing.
 */
export function keyGateBlockedReason(
  orgId: string,
  cfg: Parameters<typeof hasOrgProvidedKey>[0],
): string | null {
  if (isProtectedOrg(orgId)) return null;
  if (hasOrgProvidedKey(cfg)) return null;
  // Nothing to protect: with no platform keys configured, a run falls through
  // to the clearly-labeled simulator and costs nothing. Blocking here would
  // only break local development and the test suite.
  if (!platformHasEnvKeys()) return null;
  return "Add your own AI provider key in Settings → AI Providers to run checks in this workspace.";
}

/** Whether the deployment itself holds any provider credential worth guarding. */
export function platformHasEnvKeys(): boolean {
  return Boolean(
    env.OPENROUTER_API_KEY ||
      env.OPENAI_API_KEY ||
      env.ANTHROPIC_API_KEY ||
      env.GEMINI_API_KEY ||
      env.PERPLEXITY_API_KEY ||
      env.XAI_API_KEY,
  );
}
