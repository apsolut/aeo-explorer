import Link from "next/link";
import { SampleDataChip } from "@/features/aeo/components/sample-data-banner";
import type { DashboardSnapshot } from "@/features/aeo/queries";
import { DeltaBadge, SectionHeading, StatusBadge } from "@/shared/components";
import { engineName } from "@/features/aeo/lib/engine-names";

/**
 * Coverage by AI engine: how often each engine's answers mention the brand in the
 * window, with an honest delta vs the previous window. Replaces the dashboard's
 * former latest-run Yes/No bars (a single coin-flip snapshot, not a decision aid).
 */
export function EngineCoverage({
  models,
  days,
  orgSlug,
  hasProviderKey,
  simulatedInWindow,
  canRun,
}: {
  models: DashboardSnapshot["models"];
  days: number;
  orgSlug: string;
  hasProviderKey: boolean;
  simulatedInWindow: number;
  /** aeo:run (owner/admin). Read-only members get no "run a check" link. */
  canRun: boolean;
}) {
  const base = `/app/${orgSlug}`;
  const strong = models.filter((m) => m.rate >= 50).length;
  const weakest = models.length > 0 ? models[models.length - 1] : undefined;
  return (
    <section className="flex flex-col gap-3" data-testid="dash-engine-coverage">
      <SectionHeading
        title="Coverage by AI engine"
        description={`Share of each engine's answers that mention your brand — last ${days} days`}
        action={
          <span className="flex items-center gap-2">
            {simulatedInWindow > 0 ? <SampleDataChip /> : null}
            <Link
              href={`${base}/models`}
              className="text-xs font-medium text-primary hover:underline"
            >
              All models →
            </Link>
          </span>
        }
      />
      <div className="rounded-lg border bg-card p-4 text-card-foreground">
        {models.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No engine answers in the last {days} days.
            {canRun ? (
              <>
                {" "}
                <Link href={`${base}/monitor`} className="font-medium text-primary hover:underline">
                  Run a visibility check
                </Link>
              </>
            ) : null}
          </p>
        ) : (
          <>
            <p className="text-sm font-medium">
              {strong} of {models.length} engines mention you in at least half their answers
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
              Green means the engine mentions you in 50% or more of its answers.
            </p>
            <ul className="mt-2 divide-y" aria-label="Mention rate by AI engine">
              {models.map((m) => (
                <li key={m.model} className="flex items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 break-words font-semibold">
                    {engineName(m.model)}
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {m.mentions} of {m.responses} answers
                  </span>
                  {m.prevRate != null ? (
                    <DeltaBadge
                      text={`${m.rate - m.prevRate >= 0 ? "+" : ""}${m.rate - m.prevRate} pts`}
                      direction={
                        m.rate - m.prevRate > 0 ? "up" : m.rate - m.prevRate < 0 ? "down" : "flat"
                      }
                    />
                  ) : (
                    <span className="text-xs text-muted-foreground/70">no prior</span>
                  )}
                  <StatusBadge status={m.rate >= 50 ? "success" : "muted"}>{m.rate}%</StatusBadge>
                </li>
              ))}
            </ul>
            {weakest && weakest.rate < 40 ? (
              <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
                Lowest coverage:{" "}
                <span className="font-medium text-foreground">{weakest.model}</span> at{" "}
                {weakest.rate}% —{" "}
                <Link
                  href={`${base}/action-plans`}
                  className="font-medium text-primary hover:underline"
                >
                  see recommended actions
                </Link>
              </p>
            ) : null}
          </>
        )}
        {!hasProviderKey ? (
          <p className="mt-2 border-t pt-2 text-xs text-muted-foreground">
            These are simulated answers.{" "}
            <Link
              href={`${base}/settings/ai-models`}
              className="font-medium text-primary hover:underline"
            >
              Connect an AI provider
            </Link>{" "}
            to measure real engines.
          </p>
        ) : null}
      </div>
    </section>
  );
}
