import {
  type AeoProgress,
  getAeoAiConfig,
  getAeoProgress,
  listAeoCompetitors,
  type MonitorOverview,
} from "@/features/aeo/queries";
import { workspaceCapabilities } from "@/features/aeo/lib/capabilities";
import {
  pickShowcaseWorkspace,
  type ShowcaseWorkspace,
} from "@/features/aeo/lib/showcase-workspace";
import type { GettingStartedStep } from "@/features/onboarding/components/getting-started";
import { GettingStartedCard } from "@/features/onboarding/components/getting-started-card";
import { env } from "@/lib/config/env";
import type { AppContext } from "@/lib/tenancy";
import { listUserOrganizations } from "@/lib/tenancy";

/**
 * Link to the live showcase workspace, when this user can actually open it.
 *
 * Membership-gated on purpose: non-members get a 404 on the showcase (golden
 * rule 10), so an unconditional link would be a broken promise for every
 * account created before auto-join was configured. When guest-read ships,
 * this gate widens to "showcase configured" and nothing else changes here.
 */
export async function findShowcaseWorkspace(ctx: AppContext): Promise<ShowcaseWorkspace | null> {
  if (!env.DEMO_SHOWCASE_ORG_ID) return null;
  try {
    return pickShowcaseWorkspace({
      showcaseOrgId: env.DEMO_SHOWCASE_ORG_ID,
      currentOrgId: ctx.org.id,
      orgs: await listUserOrganizations(ctx.user.id),
    });
  } catch {
    return null;
  }
}

export async function showcaseDemoLink(
  ctx: AppContext,
): Promise<{ href: string; label: string; description: string } | null> {
  try {
    const showcase = await findShowcaseWorkspace(ctx);
    if (!showcase) return null;
    return {
      href: showcase.href,
      label: "See the full live demo",
      description: "A live example workspace, checked daily. You can look but not change anything.",
    };
  } catch {
    return null;
  }
}

/**
 * AEO CMO specific Getting Started checklist (server component).
 * Exactly per DASHBOARD_PLAN.md section 3:
 * - Extend queries: getAeoProgress(ctx) provides real queryCount/runCount/citationCount (from aeoQueries + aeoVisibilityRuns + aeoCitations).
 * - Dashboard fetchDashboardOverview + pass props to server-friendly component (accepts optional progress/monitorOverview/ownedStats).
 * - Real counts + citation gating for non-owned.
 * - Prefer server data (props) over internal calls.
 * - Hide complete (every step done → return null).
 * - Use shared GettingStartedCard (title supported).
 * - Real from getMonitorOverview (query/run) + getAeoProgress (citation etc).
 * - LS/generic is separate, not used for AEO path (fallback only outside).
 */
export async function AeoGettingStarted({
  ctx,
  progress,
  monitorOverview,
  ownedStats,
}: {
  ctx: AppContext;
  progress?: AeoProgress;
  monitorOverview?: MonitorOverview;
  ownedStats?: {
    nonOwnedCount?: number;
    totalCitations?: number;
    ownedCount?: number;
    ownedRate?: number;
    missingProxy?: number;
  };
}) {
  // The checklist is setup work (connect keys, add questions, run checks). A
  // read-only member (showcase visitor, non-admin teammate) cannot do any of it.
  if (!workspaceCapabilities(ctx).canRun) return null;

  // Prefer server data passed from page (via fetchDashboardOverview which does real parallel getAeoProgress + getMonitorOverview + getOwnedVsMissingStats).
  // Only fetch inside on absence (resilience / direct use).
  const prog = progress
    ? progress
    : await getAeoProgress(ctx).catch(() => ({
        queryCount: 0,
        activeCount: 0,
        runCount: 0,
        citationCount: 0,
        responseCount: 0,
      }));

  // Real queryCount/runCount from monitorOverview (getMonitorOverview) + citationCount from getAeoProgress.
  const queryCount = monitorOverview?.totalQueries ?? prog.queryCount ?? 0;
  const runCount = monitorOverview?.recentRuns ?? prog.runCount ?? 0;
  const citationCount = prog.citationCount ?? 0;
  void ownedStats; // no longer drives a step; prop kept so call sites don't churn

  // Steps 1–2 are PREREQUISITES, not polish. A run without an owned brand
  // entity has nothing to detect (visibility is "% of answers naming YOU"),
  // and in production keyGateBlockedReason refuses to run at all until the
  // workspace has its own provider key. The old order promised "Run" as step
  // 2 and then bounced the user off both gates.
  const [comps, aiCfg] = await Promise.all([
    listAeoCompetitors(ctx).catch(() => []),
    getAeoAiConfig(ctx).catch(() => null),
  ]);
  const hasOwnedBrand = comps.some((c) => c.isOwned);
  // Presence only — the decrypted values never leave this server component.
  const hasProviderKey = !!(
    aiCfg &&
    (aiCfg.openrouterKey ||
      aiCfg.openaiKey ||
      aiCfg.anthropicKey ||
      aiCfg.geminiKey ||
      aiCfg.perplexityKey ||
      aiCfg.xaiKey)
  );

  const hasQueries = queryCount > 0;
  const hasRuns = runCount > 0;
  const hasCitations = citationCount > 0;

  const base = `/app/${ctx.org.slug}`;
  const steps: GettingStartedStep[] = [
    {
      key: "add-brand",
      label: "Add your brand & competitors",
      href: `${base}/competitors`,
      done: hasOwnedBrand,
    },
    {
      key: "add-key",
      label: "Connect your AI accounts",
      href: `${base}/settings/ai-models`,
      done: hasProviderKey,
    },
    {
      key: "add-queries",
      label: "Add the questions your buyers ask",
      href: `${base}/monitor`,
      done: hasQueries,
    },
    {
      key: "run-check",
      label: "Run your first check",
      href: `${base}/monitor`,
      done: hasRuns,
    },
    {
      key: "review-citations",
      label: "See which websites AI quotes",
      href: `${base}/citations`,
      done: hasCitations,
    },
    {
      key: "generate-plan",
      label: "Get your next steps",
      href: `${base}/action-plans`,
      done: hasRuns,
    },
  ];

  if (steps.every((s) => s.done)) return null;

  const demo = await showcaseDemoLink(ctx);

  return (
    <GettingStartedCard
      orgId={ctx.org.id}
      steps={steps}
      title="Getting started with AEO Explorer"
      demo={demo ?? undefined}
    />
  );
}
