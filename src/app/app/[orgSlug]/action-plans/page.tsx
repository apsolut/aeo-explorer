import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { type ActionRecommendation, getActionRecommendations } from "@/features/aeo/queries";
import { workspaceCapabilities } from "@/features/aeo/lib/capabilities";
import { getAppContext } from "@/lib/tenancy";
import { EmptyState, ErrorBoundary, PageHeader } from "@/shared/components";
import { Button } from "@/shared/components/ui/button";

/** Contextual call-to-action label derived from the recommendation's destination. */
function ctaLabel(href: string): string {
  if (href.includes("/monitor")) return "Open these questions";
  if (href.includes("/citations")) return "See the sources";
  if (href.includes("/competitors")) return "Compare competitors";
  if (href.includes("/models")) return "See each AI engine";
  return "See details";
}

/** Simple, honest impact label from the list position (the generator ranks by impact). */
function impactFor(index: number): { label: string; className: string } {
  if (index === 0) return { label: "Biggest impact", className: "bg-coral-soft text-foreground" };
  if (index < 3) return { label: "High impact", className: "bg-violet-soft text-violet" };
  return { label: "Worth doing", className: "bg-muted text-muted-foreground" };
}

export default async function ActionPlansPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);
  const { canRun } = workspaceCapabilities(ctx);

  const recs = await getActionRecommendations(ctx).catch(() => []);

  return (
    <div className="flex w-full max-w-4xl flex-col gap-8">
      <PageHeader
        title="Next steps"
        description="What to do this week, based on your latest checks, sources and competitors. Start at the top."
      />

      <ErrorBoundary>
        {recs.length > 0 ? (
          <ol className="grid gap-4">
            {recs.map((rec: ActionRecommendation, i) => {
              const href = rec.href || `/app/${orgSlug}/monitor`;
              const recKey = rec.title || rec.detail || rec.href || "";
              const impact = impactFor(i);
              return (
                <li
                  key={recKey}
                  className={
                    i === 0
                      ? "fg-headline flex gap-4 rounded-[18px] border bg-card p-5 shadow-md sm:p-6"
                      : "flex gap-4 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6"
                  }
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-violet text-sm font-extrabold text-white">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${impact.className}`}
                    >
                      {impact.label}
                    </span>
                    <h2 className="mt-2 text-lg font-extrabold leading-snug tracking-tight">
                      {rec.title}
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {rec.detail}
                    </p>
                    <Button
                      asChild
                      size="sm"
                      variant={i === 0 ? "default" : "outline"}
                      className="mt-4"
                    >
                      <Link href={href}>
                        {ctaLabel(href)} <ArrowRight aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <EmptyState
            title="No next steps yet"
            description={
              canRun
                ? "Run a check on your questions. We turn the results into a short list of things to do."
                : "Once this workspace has run checks, we turn the results into a short list of things to do."
            }
            action={
              canRun ? (
                <Button asChild size="sm">
                  <Link href={`/app/${orgSlug}/monitor`}>Go to questions</Link>
                </Button>
              ) : undefined
            }
          />
        )}
      </ErrorBoundary>
    </div>
  );
}
