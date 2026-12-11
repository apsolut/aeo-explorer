import { FlaskConical } from "lucide-react";
import Link from "next/link";
import type { DataQuality } from "@/features/aeo/queries";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

/**
 * Honest labeling for simulator output (aeoLlmResponses.simulated).
 * Shown whenever what the user sees is not (entirely) real AI-engine data:
 * - No provider connected → every future run is simulated; say so and link the fix.
 * - Provider connected but history contains simulated rows → quieter provenance note.
 * Renders nothing when the org has a provider and a fully real history.
 */
export function SampleDataBanner({ quality, orgSlug }: { quality: DataQuality; orgSlug: string }) {
  const { hasProviderKey, totalResponses, simulatedResponses } = quality;
  const allClean = hasProviderKey && simulatedResponses === 0;
  if (allClean) return null;

  if (!hasProviderKey) {
    return (
      <Alert data-testid="sample-data-banner">
        <FlaskConical strokeWidth={1.75} />
        <AlertTitle>Preview answers are simulated in this workspace</AlertTitle>
        <AlertDescription>
          No AI account is connected to this workspace yet, so these answers are simulated to show
          how the app works. Connect an AI account to run real checks.
        </AlertDescription>
        {/* Below the text (not the absolute AlertAction slot), so on phones the
            button never squeezes the copy into a narrow column. */}
        <div className="col-start-2 mt-2">
          <Button asChild size="sm" variant="outline">
            <Link href={`/app/${orgSlug}/settings/ai-models`}>Connect an AI account</Link>
          </Button>
        </div>
      </Alert>
    );
  }

  // Provider connected, but part of the stored history predates it.
  if (simulatedResponses > 0) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="sample-data-note">
        <FlaskConical className="mr-1 inline size-3 align-[-2px]" strokeWidth={1.75} />
        {simulatedResponses} of {totalResponses} saved answers are simulated, from before you
        connected an AI account. Charts include them until new checks replace them.
      </p>
    );
  }

  return null;
}

/** Compact provenance chip for chart/section headers when the data shown includes simulator output. */
export function SampleDataChip() {
  return (
    <Badge variant="secondary" className="gap-1 text-xs font-normal" data-testid="sample-data-chip">
      <FlaskConical className="size-3" strokeWidth={1.75} />
      Simulated
    </Badge>
  );
}
