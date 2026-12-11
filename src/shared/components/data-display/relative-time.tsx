"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/shared/lib/utils";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** Deterministic (UTC, locale-free) so server HTML === first client render. */
function formatAbsolute(date: Date): string {
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}, ${date.getUTCHours()}:${minutes} UTC`;
}

const UNITS: Array<{ unit: Intl.RelativeTimeFormatUnit; ms: number }> = [
  { unit: "year", ms: 365 * 24 * 60 * 60 * 1000 },
  { unit: "month", ms: 30 * 24 * 60 * 60 * 1000 },
  { unit: "week", ms: 7 * 24 * 60 * 60 * 1000 },
  { unit: "day", ms: 24 * 60 * 60 * 1000 },
  { unit: "hour", ms: 60 * 60 * 1000 },
  { unit: "minute", ms: 60 * 1000 },
];

function formatRelative(date: Date, now: Date): string {
  const diff = date.getTime() - now.getTime();
  const abs = Math.abs(diff);
  if (abs < 45 * 1000) return "just now";
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const { unit, ms } of UNITS) {
    if (abs >= ms) return rtf.format(Math.trunc(diff / ms), unit);
  }
  return "just now";
}

/**
 * Hydration-safe relative timestamp (design-system §7 Data display).
 * Renders a deterministic absolute string on the server / first paint, then
 * swaps to a locale-aware relative phrase after mount; the absolute moment
 * always lives in the `title` attribute.
 */
export function RelativeTime({
  date,
  className,
  ...props
}: Omit<React.ComponentProps<"time">, "dateTime" | "title" | "children"> & {
  date: Date | string | number;
}) {
  const parsed = useMemo(() => {
    try {
      const d = new Date(date);
      // Resilience: bad data/LLM/DB timestamps (NaN, nullish, future garbage) → epoch fallback (never crash .getTime / toISOString)
      return Number.isNaN(d.getTime()) ? new Date(0) : d;
    } catch {
      return new Date(0);
    }
  }, [date]);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    // Keep fresh while on screen; minute granularity is plenty.
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const absolute = formatAbsolute(parsed);
  return (
    <time
      dateTime={parsed.toISOString()}
      title={absolute}
      className={cn("tabular-nums", className)}
      {...props}
    >
      {now ? formatRelative(parsed, now) : absolute}
    </time>
  );
}
