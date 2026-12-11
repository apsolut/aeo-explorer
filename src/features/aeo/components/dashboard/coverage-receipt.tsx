import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { engineName } from "@/features/aeo/lib/engine-names";
import type { CoverageReceipt } from "@/features/aeo/lib/coverage";

const fmt = new Intl.NumberFormat("en-US");

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="text-lg font-extrabold tabular-nums tracking-tight">{value}</dd>
      {note ? <dd className="text-[13px] leading-snug text-muted-foreground">{note}</dd> : null}
    </div>
  );
}

/**
 * Coverage & methodology receipt: what was actually checked in the window,
 * counted from stored rows, with gaps stated plainly instead of hidden.
 */
export function CoverageReceiptCard({
  receipt,
  orgSlug,
}: {
  receipt: CoverageReceipt;
  orgSlug: string;
}) {
  const r = receipt;
  const lastDate = r.lastCheckAt
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(
        new Date(r.lastCheckAt * 1000),
      )
    : "—";
  const lastCheck = r.lastCheckAt
    ? `${new Intl.DateTimeFormat("en-US", { timeStyle: "short", timeZone: "UTC" }).format(new Date(r.lastCheckAt * 1000))} UTC`
    : "None in this window";

  return (
    <section
      aria-labelledby="coverage-receipt-title"
      data-testid="dash-coverage-receipt"
      className="flex flex-col gap-4 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
            <ReceiptText aria-hidden="true" className="size-4" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id="coverage-receipt-title" className="text-lg font-extrabold tracking-tight">
              Coverage &amp; methodology receipt
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Exactly what was checked in the last {r.days} days, counted from stored answers. No
              estimates.
            </p>
          </div>
        </div>
        <Link
          href={`/blog/what-an-ai-visibility-score-can-and-cannot-tell-you`}
          className="text-sm font-semibold text-primary hover:underline"
        >
          What a score can’t tell you →
        </Link>
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        <Stat
          label="Checks run"
          value={fmt.format(r.runs)}
          note={`${fmt.format(r.questionsChecked)} of ${fmt.format(r.activeQuestions)} active questions`}
        />
        <Stat
          label="AI answers read"
          value={fmt.format(r.answers)}
          note={`${r.engines.length} engines`}
        />
        <Stat
          label="Citations with a URL"
          value={r.urlCoveragePct === null ? "—" : `${r.urlCoveragePct}%`}
          note={`${fmt.format(r.citationsWithUrl)} of ${fmt.format(r.citations)} citations`}
        />
        <Stat label="Last check" value={lastDate} note={lastCheck} />
      </dl>

      <div className="flex flex-col gap-2">
        <p className="text-[13px] font-semibold text-foreground">Engines checked</p>
        {r.engines.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {r.engines.map((e) => (
              <li
                key={e.model}
                className="inline-flex flex-wrap items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-[13px]"
              >
                <span className="font-semibold">{engineName(e.model)}</span>
                <span className="text-muted-foreground">
                  {fmt.format(e.answers)} answers
                  {e.simulated > 0 ? `, ${fmt.format(e.simulated)} simulated` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No engine answered in this window.</p>
        )}
      </div>

      <div className="flex flex-col gap-1.5 rounded-[14px] bg-muted/60 px-4 py-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[13px] font-semibold text-foreground">Known gaps</p>
          <Link
            href={`/app/${orgSlug}/citations`}
            className="text-[13px] font-semibold text-primary hover:underline"
          >
            See the sources →
          </Link>
        </div>
        {r.gaps.length > 0 ? (
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed text-muted-foreground">
            {r.gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            None found in this window. AI answers still vary from run to run, so treat single checks
            as samples.
          </p>
        )}
      </div>
    </section>
  );
}
