import { ArrowRight, Target } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { cn } from "@/shared/lib/utils";

/**
 * ActionRecommendation shape (1:1 with features/aeo/queries ActionRecommendation + demo-data DemoActionRecommendation for gallery).
 * DEMO_* shapes used exclusively for /dev/visual gallery fallback labels. This shared component accepts plain matching shape from real queries (getActionRecommendations returns [] or real) or gallery.
 * §15 sync enforced.
 */
type ActionRecommendationShape = { title: string; detail: string; href?: string };

interface WeeklyActionPlanPreviewProps extends React.ComponentProps<"div"> {
  items: ActionRecommendationShape[];
  /** Full href to the action plans page for this org, e.g. `/app/acme/action-plans` */
  href: string;
  /** Max items to show in preview (default 4) */
  max?: number;
}

/**
 * Weekly Action Plan preview card (simple list style).
 * Preview shows max 4 items + "View full plan" link.
 * Real recs (or []) only from getActionRecommendations generator: multi-source rule-based from swarm runs (low-vis aeoVisibilityRuns + ownedStats aeoCitations + brandMentions + modelsSummary). Detect/insert in actions produce the signals.
 * Shape 1:1 with queries ActionRecommendation (and demo gallery shape). DEMO_* exclusively labels/gallery fallback per Segment 15. Quiet inline empty; rich EmptyState on /action-plans.
 * Always renders header/footer. Used in dashboard Action Plans section + /action-plans page.
 */
export function WeeklyActionPlanPreview({
  items,
  href,
  max = 4,
  className,
  ...props
}: WeeklyActionPlanPreviewProps) {
  const safeItems = Array.isArray(items) ? items : [];
  const visible = safeItems.slice(0, max);

  return (
    <div
      data-slot="weekly-action-plan-preview"
      data-testid="weekly-action-plan-preview"
      className={cn(
        "overflow-hidden rounded-[18px] border bg-card text-card-foreground shadow-sm",
        className,
      )}
      {...props}
    >
      <div className="fg-headline flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-xl bg-coral text-white">
            <Target aria-hidden="true" className="size-4" />
          </span>
          <div>
            <p className="text-base font-bold">Next steps this week</p>
            <p className="text-xs text-muted-foreground">
              Ranked by how much they can move your numbers
            </p>
          </div>
        </div>
        <Link
          href={href}
          className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-primary hover:bg-coral-soft focus-ring"
        >
          See all steps
          <ArrowRight className="size-3.5" />
        </Link>
      </div>

      {visible.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-muted-foreground">
          Nothing urgent this week. Your numbers look healthy.
        </p>
      ) : (
        <ul className="divide-y">
          {visible.map((rec, index) => (
            <li
              key={`${rec.title || "rec"}-${rec.detail || rec.href || "item"}`}
              className="flex gap-3 px-5 py-4"
            >
              <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-violet text-xs font-bold text-white">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold leading-snug">{rec.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{rec.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {visible.length > 0 ? (
        <div className="border-t px-5 py-3 text-xs text-muted-foreground">
          {safeItems.length} next {safeItems.length === 1 ? "step" : "steps"} this week
        </div>
      ) : null}
    </div>
  );
}
