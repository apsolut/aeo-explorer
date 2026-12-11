import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/shared/lib/utils";

/**
 * Change chip (DESIGN-SYSTEM.md §6.8). Good = green with an up arrow and "+", bad = amber
 * with a down arrow and "−". Never coral, never red, and never colour alone.
 */
export function Delta({
  value,
  unit = " pts",
  invert = false,
  className,
}: {
  value: number | null | undefined;
  unit?: string;
  /** For metrics where down is good (e.g. "questions you lose"). */
  invert?: boolean;
  className?: string;
}) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className={cn("text-xs text-muted-foreground", className)}>No earlier data</span>;
  }
  const rounded = Math.round(value);
  const good = invert ? rounded < 0 : rounded > 0;
  const flat = rounded === 0;
  const Icon = flat ? Minus : rounded > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
        flat
          ? "bg-muted text-muted-foreground"
          : good
            ? "bg-good-soft text-good"
            : "bg-bad-soft text-bad",
        className,
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {rounded > 0 ? "+" : rounded < 0 ? "−" : "±"}
      {Math.abs(rounded)}
      {unit}
    </span>
  );
}
