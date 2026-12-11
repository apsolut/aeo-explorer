import { cn } from "@/shared/lib/utils";

export type Intent = "Comparison" | "Research" | "Buying" | "Alternatives" | "How-to";

const STYLES: Record<Intent, string> = {
  Comparison: "bg-violet-soft text-violet",
  Research: "bg-cat-2/10 text-[color-mix(in_oklab,var(--cat-2),black_25%)] dark:text-cat-2",
  Buying: "bg-good-soft text-good",
  Alternatives: "bg-cat-4/10 text-cat-4",
  "How-to": "bg-muted text-muted-foreground",
};

/** Guess the buyer intent of a question from its wording (plain-language label for pills). */
export function guessIntent(question: string): Intent {
  const q = question.toLowerCase();
  if (/\b(vs\.?|versus|compare|comparison|better than)\b/.test(q)) return "Comparison";
  if (/\b(alternative|instead of|replace)\b/.test(q)) return "Alternatives";
  if (/\b(price|pricing|cost|buy|cheap|affordable|plan)\b/.test(q)) return "Buying";
  if (/\b(how (do|to|can)|set ?up|guide)\b/.test(q)) return "How-to";
  return "Research";
}

/** Intent pill (DESIGN-SYSTEM.md §6.10): 24px tall, pill radius, 13px semibold label. */
export function IntentPill({ intent, className }: { intent: Intent; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        STYLES[intent],
        className,
      )}
    >
      {intent}
    </span>
  );
}
