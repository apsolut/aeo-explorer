import { cn } from "@/shared/lib/utils";
import { SWEEP_ORDER } from "./preview-data";

function Chips({ hidden }: { hidden?: boolean }) {
  return (
    <ul
      aria-hidden={hidden ? true : undefined}
      className={cn(
        "fg-engine-group flex shrink-0 items-center gap-3 pr-3",
        hidden && "fg-engine-dup",
      )}
    >
      {SWEEP_ORDER.map((name, i) => (
        <li
          key={name}
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border bg-background px-4 py-1.5 text-sm font-bold tracking-tight shadow-xs"
        >
          <span
            aria-hidden="true"
            className={cn(
              "fg-engine-dot size-2 rounded-full",
              i % 2 === 0 ? "bg-coral" : "bg-violet",
            )}
            style={{ "--dot-i": i } as React.CSSProperties}
          />
          {name}
        </li>
      ))}
    </ul>
  );
}

/**
 * Engines strip: engine chips drifting left to right in a seamless CSS loop (two identical
 * groups, the second hidden from assistive tech). Pauses on hover. Under reduced motion it
 * becomes a clean wrapped static row.
 */
export function EngineStrip({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-[1200px] flex-col items-center gap-3 px-5 py-6 sm:flex-row sm:gap-6 sm:px-8",
        className,
      )}
    >
      <span className="shrink-0 text-sm font-semibold text-muted-foreground">
        We ask the engines your buyers use:
      </span>
      <div className="fg-engine-marquee relative w-full min-w-0 flex-1 overflow-hidden">
        <div className="fg-engine-track flex w-max items-center">
          <Chips />
          <Chips hidden />
          <Chips hidden />
          <Chips hidden />
        </div>
      </div>
    </div>
  );
}
