import { cn } from "@/shared/lib/utils";
import { ChanceDots } from "./chance-dots";
import { Delta } from "./delta";
import { IntentPill } from "./intent-pill";
import { MiniSparkline } from "./mini-sparkline";
import { PREVIEW } from "./preview-data";

/** Card shell used by the preview pieces. */
function PCard({
  className,
  children,
  style,
}: {
  className?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={cn(
        "rounded-[18px] border bg-card p-4 text-card-foreground shadow-md sm:p-5",
        className,
      )}
      style={style}
    >
      {children}
    </div>
  );
}

export function ShareOfVoiceCard({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <PCard className={className} style={style}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">
            Share of voice in AI answers
          </p>
          <p className="mt-1 text-4xl font-extrabold tracking-tight tabular-nums">
            {PREVIEW.share}%
          </p>
        </div>
        <Delta value={PREVIEW.shareDelta} />
      </div>
      <MiniSparkline
        values={PREVIEW.shareTrend}
        width={240}
        height={48}
        className="mt-3 w-full text-coral"
      />
      <p className="mt-2 text-xs text-muted-foreground">{PREVIEW.brand} · last 30 days</p>
    </PCard>
  );
}

export function EngineBarsCard({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <PCard className={className} style={style}>
      <p className="text-xs font-semibold text-muted-foreground">Mentioned by each AI engine</p>
      <ul className="mt-3 space-y-2.5">
        {PREVIEW.engines.map((e) => (
          <li
            key={e.name}
            className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-2 text-sm"
          >
            <span className="font-medium">{e.name}</span>
            <span className="h-2 rounded-full bg-violet/12">
              <span className="block h-2 rounded-full bg-violet" style={{ width: `${e.value}%` }} />
            </span>
            <span className="text-right text-xs font-semibold tabular-nums">{e.value}%</span>
          </li>
        ))}
      </ul>
    </PCard>
  );
}

export function ChanceCard({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <PCard className={className} style={style}>
      <p className="text-xs font-semibold text-muted-foreground">Chance to win each question</p>
      <ul className="mt-3 space-y-3">
        {PREVIEW.questions.map((q) => (
          <li key={q.q} className="flex flex-col gap-1.5">
            <span className="text-sm font-medium leading-snug">{q.q}</span>
            <span className="flex flex-wrap items-center gap-2">
              <IntentPill intent={q.intent} />
              <ChanceDots level={q.level} />
            </span>
          </li>
        ))}
      </ul>
    </PCard>
  );
}

/**
 * Landing hero preview: a calm, flat mini dashboard built from real tokens (no screenshot,
 * no image file). Fictional Northwind data.
 */
export function GrowthPreview({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("relative select-none", className)}>
      <div className="rounded-[24px] border bg-background/80 p-3 shadow-lg backdrop-blur sm:p-4">
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-[18px] bg-card px-4 py-3 shadow-xs fg-headline">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-coral text-sm font-extrabold text-white">
            1
          </span>
          <p className="min-w-0 flex-1 text-sm font-semibold leading-snug">
            You are now the most recommended BI tool in AI answers.
          </p>
          <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">
            See 3 next steps
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-[1.1fr_1fr]">
          <ShareOfVoiceCard className="shadow-xs" />
          <EngineBarsCard className="shadow-xs" />
        </div>
        <ChanceCard className="mt-3 shadow-xs" />
      </div>
    </div>
  );
}
