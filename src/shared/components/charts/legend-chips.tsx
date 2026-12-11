"use client";

import { cn } from "@/shared/lib/utils";
import { chipStyleForColor } from "./entity-colors";

export type LegendChipItem = {
  key: string;
  label: string;
  color: string;
};

/**
 * Small top-right legend (§6.5) in the record-tag chip look: identity-color
 * text on a ~12% wash, so legend and series always agree. With `onToggle`
 * the chips become click-to-toggle series visibility (§6.7).
 *
 * Internal to the chart kit — not exported from the barrel.
 */
export function LegendChips({
  items,
  hidden,
  onToggle,
  className,
}: {
  items: LegendChipItem[];
  hidden?: ReadonlySet<string>;
  onToggle?: (key: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-end gap-1.5", className)}>
      {items.map((item) => {
        const isHidden = hidden?.has(item.key) ?? false;
        const chipClass = cn(
          "rounded-md px-1.5 py-0.5 text-xs leading-4 font-medium whitespace-nowrap",
          isHidden && "opacity-40",
        );
        const style = chipStyleForColor(item.color);
        if (!onToggle) {
          return (
            <span key={item.key} className={chipClass} style={style}>
              {item.label}
            </span>
          );
        }
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={!isHidden}
            onClick={() => onToggle(item.key)}
            className={cn(
              chipClass,
              "cursor-pointer transition-opacity outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50",
              isHidden && "line-through",
            )}
            style={style}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
