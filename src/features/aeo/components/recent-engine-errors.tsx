import { AlertTriangle, CheckCircle2 } from "lucide-react";
import Link from "next/link";

import type { EngineErrorKind, EngineErrorsPage } from "@/features/aeo/engine-errors";
import { engineName } from "@/features/aeo/lib/engine-names";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";

/**
 * "Recent engine errors" for workspace admins on Settings → AI accounts.
 * Shows when an engine could not answer (invalid/expired key, out of credits,
 * rate limited, …). Reasons are sanitized at write time and never contain keys.
 * Bounded: `ENGINE_ERRORS_PAGE_SIZE` rows per page, with kind and engine filters.
 */

export interface RecentEngineErrorsProps {
  data: EngineErrorsPage;
  orgSlug: string;
  kind: EngineErrorKind | "all";
  model: string | null;
}

const KINDS: Array<{ value: EngineErrorKind | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "failed", label: "Failed" },
  { value: "skipped", label: "Skipped" },
];

function hrefFor(
  orgSlug: string,
  opts: { kind: EngineErrorKind | "all"; model: string | null; page?: number },
): string {
  const sp = new URLSearchParams();
  if (opts.kind !== "all") sp.set("errKind", opts.kind);
  if (opts.model) sp.set("errEngine", opts.model);
  if (opts.page && opts.page > 1) sp.set("errPage", String(opts.page));
  const qs = sp.toString();
  return `/app/${orgSlug}/settings/ai-models${qs ? `?${qs}` : ""}#recent-engine-errors`;
}

function formatAt(at: number | null): { iso?: string; text: string } {
  if (at == null) return { text: "time unknown" };
  const d = new Date(at * 1000);
  return {
    iso: d.toISOString(),
    text: `${d.toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    })} UTC`,
  };
}

export function RecentEngineErrors({ data, orgSlug, kind, model }: RecentEngineErrorsProps) {
  const filtered = kind !== "all" || !!model;
  const first = (data.page - 1) * data.pageSize + 1;
  const last = Math.min(data.total, data.page * data.pageSize);
  const hasErrors = data.models.length > 0;

  return (
    <section
      id="recent-engine-errors"
      className="rounded-xl border bg-card p-6"
      aria-labelledby="recent-engine-errors-title"
      data-testid="recent-engine-errors"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="recent-engine-errors-title"
            className="flex items-center gap-2 text-base font-semibold"
          >
            {hasErrors ? (
              <AlertTriangle className="size-4 text-destructive" strokeWidth={1.75} aria-hidden />
            ) : (
              <CheckCircle2 className="size-4 text-good" strokeWidth={1.75} aria-hidden />
            )}
            Recent engine errors
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Engines that could not answer a visibility check, newest first. For example, an invalid
            or expired API key, no credits left, or a provider rate limit. Failed and skipped
            engines are not counted in visibility scores.
          </p>
        </div>
      </div>

      {hasErrors ? (
        <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="engine-errors-filters">
          <span className="text-xs text-muted-foreground">Show:</span>
          {KINDS.map((k) => (
            <Button
              key={k.value}
              asChild
              size="sm"
              variant={kind === k.value ? "secondary" : "ghost"}
            >
              <Link
                href={hrefFor(orgSlug, { kind: k.value, model })}
                aria-current={kind === k.value ? "true" : undefined}
              >
                {k.label}
              </Link>
            </Button>
          ))}
          {data.models.length > 1 ? (
            <>
              <span className="ml-2 text-xs text-muted-foreground">Engine:</span>
              <Button asChild size="sm" variant={model ? "ghost" : "secondary"}>
                <Link href={hrefFor(orgSlug, { kind, model: null })}>All engines</Link>
              </Button>
              {data.models.map((m) => (
                <Button key={m} asChild size="sm" variant={model === m ? "secondary" : "ghost"}>
                  <Link href={hrefFor(orgSlug, { kind, model: m })}>{engineName(m)}</Link>
                </Button>
              ))}
            </>
          ) : null}
        </div>
      ) : null}

      {data.rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground" data-testid="engine-errors-empty">
          {filtered
            ? "No engine errors match these filters."
            : "No engine errors recorded. Every engine answered its recent checks."}
        </p>
      ) : (
        <ul className="mt-4 divide-y rounded-lg border" data-testid="engine-errors-list">
          {data.rows.map((r) => {
            const at = formatAt(r.at);
            return (
              <li key={r.id} className="flex flex-col gap-1 px-3 py-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={r.kind === "failed" ? "destructive" : "outline"}
                    className="text-xs"
                  >
                    {r.kind === "failed" ? "Failed" : "Skipped"}
                  </Badge>
                  <span className="font-medium">{engineName(r.model)}</span>
                  <time className="text-xs text-muted-foreground" dateTime={at.iso}>
                    {at.text}
                  </time>
                </div>
                <p className="break-words text-foreground/90">{r.reason}</p>
                {r.prompt ? (
                  <p className="break-words text-xs text-muted-foreground">
                    Question:{" "}
                    {r.queryId ? (
                      <Link
                        href={`/app/${orgSlug}/monitor/${r.queryId}`}
                        className="hover:underline"
                      >
                        {r.prompt}
                      </Link>
                    ) : (
                      r.prompt
                    )}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {data.total > 0 ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span data-testid="engine-errors-range">
            Showing {first}–{last} of {data.total}
          </span>
          {data.pageCount > 1 ? (
            <span className="flex items-center gap-2">
              {data.page > 1 ? (
                <Button asChild size="sm" variant="outline">
                  <Link href={hrefFor(orgSlug, { kind, model, page: data.page - 1 })}>Newer</Link>
                </Button>
              ) : null}
              <span>
                Page {data.page} of {data.pageCount}
              </span>
              {data.page < data.pageCount ? (
                <Button asChild size="sm" variant="outline">
                  <Link href={hrefFor(orgSlug, { kind, model, page: data.page + 1 })}>Older</Link>
                </Button>
              ) : null}
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
