import Link from "next/link";
import { AeoModelsConfig } from "@/features/aeo/components/aeo-models-config";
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
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);

  // Members can curate brands and prompts but must not reach provider
  // credentials. Explain rather than 404 — same pattern as the audit log page,
  // and a member landing here from the nav deserves a reason.
  if (!can(ctx.member.role, "aeo:manage-keys")) {
    return (
      <section className="flex flex-col gap-2">
        <SectionHeading title="AI providers" />
        <p className="text-sm text-muted-foreground">
          Only owners and admins can view or change this workspace&apos;s AI provider keys. You can
          still add brands and prompts, and explore every report.
        </p>
      </section>
    );
  }

  const [rawAiConfig, effectiveModels] = await Promise.all([
    getAeoAiConfig(ctx).catch(() => null),
    getEffectiveAeoModels(ctx).catch(() => [...CANONICAL_AEO_MODELS]),
  ]);

  // Use central sanitizer (queries.ts) — guarantees booleans for keys. Never secrets to client.
  const aiConfig = sanitizeAeoAiConfigForClient(rawAiConfig);

  return (
    <div className="space-y-6">
      <SectionHeading
        title="AI Providers"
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

      <p className="text-xs text-muted-foreground">
        Keys are encrypted at rest and never leave the server. Without any key, visibility checks
        run on the built-in simulator and results are labeled as sample data.
      </p>
    </div>
  );
}
