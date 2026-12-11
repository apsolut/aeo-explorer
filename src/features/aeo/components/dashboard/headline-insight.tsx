import { ArrowRight, Trophy, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { engineName } from "@/features/aeo/lib/engine-names";
import type { DashboardSnapshot } from "@/features/aeo/queries";
import { Delta } from "@/shared/components/growth/delta";
import { Button } from "@/shared/components/ui/button";

/** One plain sentence that sums up the window (pure, unit-testable). */
export function headlineFor(snapshot: DashboardSnapshot): {
  title: string;
  detail: string;
  tone: "win" | "up" | "down" | "neutral";
} {
  const ents = [...snapshot.entities].sort((a, b) => b.mentions - a.mentions);
  const you = ents.find((e) => e.isOwned);
  const leader = ents[0];
  const share = snapshot.citations.ownedShare;
  const prev = snapshot.citations.prevOwnedShare;
  const change = share != null && prev != null ? share - prev : null;
  const models = [...snapshot.models].sort((a, b) => b.rate - a.rate);
  const best = models[0];
  const worst = models.length > 1 ? models[models.length - 1] : undefined;
  const engineLine =
    best && worst
      ? `${engineName(best.model)} mentions you most (${best.rate}% of answers); ${engineName(worst.model)} least (${worst.rate}%).`
      : best
        ? `${engineName(best.model)} mentions you in ${best.rate}% of answers.`
        : "";

  if (!you || !leader) {
    return {
      title: "AI answers do not mention your brand yet.",
      detail:
        "Mark your own brand on the Competitors page so we can tell you apart from the others.",
      tone: "neutral",
    };
  }
  if (leader.entityId === you.entityId) {
    return {
      title: `You are the most recommended brand in AI answers, with ${you.share}% share of voice.`,
      detail: engineLine,
      tone: "win",
    };
  }
  const rank = ents.findIndex((e) => e.entityId === you.entityId) + 1;
  if (change != null && change > 0) {
    return {
      title: `You gained ${change} points of share of voice. ${leader.label} still leads with ${leader.share}%.`,
      detail: `You are number ${rank} of ${ents.length} brands. ${engineLine}`,
      tone: "up",
    };
  }
  if (change != null && change < 0) {
    return {
      title: `You lost ${Math.abs(change)} points of share of voice. ${leader.label} leads with ${leader.share}%.`,
      detail: `You are number ${rank} of ${ents.length} brands. ${engineLine}`,
      tone: "down",
    };
  }
  return {
    title: `${leader.label} is recommended most. You are number ${rank} with ${you.share}%.`,
    detail: engineLine,
    tone: "neutral",
  };
}

/**
 * Headline insight (DESIGN-SYSTEM.md §6.6): the first thing on the overview. One sentence,
 * one supporting line, the change chip and the single primary action.
 */
export function HeadlineInsight({
  snapshot,
  days,
  nextStepsHref,
  nextStepsCount,
}: {
  snapshot: DashboardSnapshot;
  days: number;
  nextStepsHref: string;
  nextStepsCount: number;
}) {
  const h = headlineFor(snapshot);
  const Icon = h.tone === "down" ? TrendingDown : h.tone === "win" ? Trophy : TrendingUp;
  const change =
    snapshot.citations.ownedShare != null && snapshot.citations.prevOwnedShare != null
      ? snapshot.citations.ownedShare - snapshot.citations.prevOwnedShare
      : null;
  return (
    <section
      data-tour="headline"
      aria-label="Headline insight"
      className="fg-headline flex flex-col gap-5 rounded-[18px] border p-5 shadow-sm sm:flex-row sm:items-center sm:p-7"
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-coral text-white shadow-sm">
        <Icon aria-hidden="true" className="size-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-muted-foreground">Headline · last {days} days</p>
        <h2 className="mt-1 text-xl font-extrabold leading-snug tracking-tight sm:text-2xl">
          {h.title}
        </h2>
        {h.detail ? (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{h.detail}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:flex-col sm:items-end">
        <Delta value={change} />
        {nextStepsCount > 0 ? (
          <Button asChild>
            <Link href={nextStepsHref}>
              See {nextStepsCount} next {nextStepsCount === 1 ? "step" : "steps"}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        ) : null}
      </div>
    </section>
  );
}
