/** Chart kit formatters (design-system §5): compact, consistent, tabular. */

export function formatCompact(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${trimZero(value / 1_000_000)}M`;
  if (Math.abs(value) >= 1_000) return `${trimZero(value / 1_000)}k`;
  return `${Math.round(value * 10) / 10}`;
}

function trimZero(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return rounded % 1 === 0 ? String(Math.round(rounded)) : rounded.toFixed(1);
}

export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function formatDateShort(value: string | number | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/**
 * Tick-safe x formatter: date-like values render compact ("Mar 4"); plain
 * category labels pass through unchanged. Numbers are treated as ms
 * timestamps only when they are large enough to be one.
 */
export function formatDateTick(value: string | number): string {
  if (typeof value === "number") {
    return value > 1e10 ? formatDateShort(value) : String(value);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : formatDateShort(date);
}

export function formatDelta(
  current: number,
  previous: number,
): {
  text: string;
  direction: "up" | "down" | "flat";
} {
  if (previous === 0) return { text: "—", direction: "flat" };
  const ratio = (current - previous) / Math.abs(previous);
  if (Math.abs(ratio) < 0.005) return { text: "±0%", direction: "flat" };
  const pct = Math.round(Math.abs(ratio) * 100);
  return ratio > 0
    ? { text: `+${pct}%`, direction: "up" }
    : { text: `-${pct}%`, direction: "down" };
}
