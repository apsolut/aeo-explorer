import Link from "next/link";
import { AeoModelsConfig } from "@/features/aeo/components/aeo-models-config";
import { RecentEngineErrors } from "@/features/aeo/components/recent-engine-errors";
import { type EngineErrorKind, getRecentEngineErrors } from "@/features/aeo/engine-errors";
import {
  CANONICAL_AEO_MODELS,
  getAeoAiConfig,
  getEffectiveAeoModels,
  sanitizeAeoAiConfigForClient,
} from "@/features/aeo/queries";
import { activeAiProvider } from "@/lib/ai/registry";
import { isProtectedOrg } from "@/lib/config/protected-orgs";
import { can, getAppContext } from "@/lib/tenancy";
import { ErrorBoundary, SectionHeading } from "@/shared/components";
import { Button } from "@/shared/components/ui/button";

export default async function AiModelsSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams?: Promise<{ errPage?: string; errKind?: string; errEngine?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([
    params,
    searchParams ??
      Promise.resolve({} as { errPage?: string; errKind?: string; errEngine?: string }),
  ]);
  const ctx = await getAppContext(orgSlug);

  // Members can curate brands and prompts but must not reach provider
  // credentials. Explain rather than 404 — same pattern as the audit log page,
  // and a member landing here from the nav deserves a reason.
  if (!can(ctx.member.role, "aeo:manage-keys")) {
    return (
      <section className="flex flex-col gap-2">
        <SectionHeading title="AI accounts" />
        <p className="text-sm text-muted-foreground">
          Only owners and admins can view or change this workspace&apos;s AI provider keys. You can
          still add brands and prompts, and explore every report.
        </p>
      </section>
    );
  }

  // Engine errors: bounded to 10 per page, filterable by kind and engine.
  const errKind: EngineErrorKind | "all" =
    sp.errKind === "failed" || sp.errKind === "skipped" ? sp.errKind : "all";
  const errEngine = sp.errEngine?.trim() ? sp.errEngine.trim().slice(0, 100) : null;
  const errPage = Math.max(1, Number.parseInt(sp.errPage ?? "1", 10) || 1);

  const [rawAiConfig, effectiveModels, engineErrors] = await Promise.all([
    getAeoAiConfig(ctx).catch(() => null),
    getEffectiveAeoModels(ctx).catch(() => [...CANONICAL_AEO_MODELS]),
    getRecentEngineErrors(ctx, { page: errPage, kind: errKind, model: errEngine }).catch(
      () => null,
    ),
  ]);

  // Use central sanitizer (queries.ts) — guarantees booleans for keys. Never secrets to client.
  const aiConfig = sanitizeAeoAiConfigForClient(rawAiConfig);

  return (
    <div className="space-y-6">
      <SectionHeading
        title="AI accounts"
        description="Choose which AI models answer your visibility checks and connect your own provider API keys (BYOK)."
        action={
          <Button asChild size="sm" variant="outline" data-testid="models-view-visibility">
            <Link href={`/app/${orgSlug}/models`}>View model performance →</Link>
          </Button>
        }
      />

      <div className="rounded-xl border bg-card p-6">
        <ErrorBoundary>
          <AeoModelsConfig
            orgSlug={orgSlug}
            initial={aiConfig}
            canonical={effectiveModels}
            platformChatFallback={isProtectedOrg(ctx.org.id) && activeAiProvider() !== null}
          />
        </ErrorBoundary>
      </div>

      {engineErrors ? (
        <RecentEngineErrors
          data={engineErrors}
          orgSlug={orgSlug}
          kind={errKind}
          model={errEngine}
        />
      ) : null}

      <p className="text-xs text-muted-foreground">
        Keys are encrypted at rest and never leave the server. Without any key, visibility checks
        skip each engine and record it as &quot;Skipped: no AI account key&quot;; no simulated
        answer is stored.
      </p>
    </div>
  );
}
