import { cn } from "@/shared/lib/utils";

export type ChanceLevel = 1 | 2 | 3 | 4 | 5;

const LABELS: Record<ChanceLevel, string> = {
  1: "Very low",
  2: "Low",
  3: "Medium",
  4: "High",
  5: "Very high",
};

/** Map a 0-100 visibility (or win likelihood) to the 1-5 "chance to win" scale. */
export function chanceFromPercent(percent: number): ChanceLevel {
  if (percent >= 80) return 5;
  if (percent >= 60) return 4;
  if (percent >= 40) return 3;
  if (percent >= 20) return 2;
  return 1;
}

/**
 * "Chance to win" dots (DESIGN-SYSTEM.md §6.9): five 8px dots, filled count = level,
 * always paired with a text label so the meaning never depends on colour alone.
 */
export function ChanceDots({
  level,
  showLabel = true,
  className,
}: {
  level: ChanceLevel;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-2", className)}>
      <span className="inline-flex gap-1" role="img" aria-label={`Chance to win: ${LABELS[level]}`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            data-on={i <= level ? "true" : undefined}
            className={cn(
              "fg-chance-dot size-2 rounded-full",
              i <= level ? "bg-violet" : "bg-violet/15 ring-1 ring-inset ring-violet/25",
            )}
            style={{ "--dot-i": i - 1 } as React.CSSProperties}
          />
        ))}
      </span>
      {showLabel ? (
        <span className="text-xs font-medium text-muted-foreground">{LABELS[level]}</span>
      ) : null}
    </span>
  );
}
