import { XIcon } from "lucide-react";
import Link from "next/link";
import { type AnalyticsFilters, filterHref } from "@/features/aeo/lib/constants";
import type { VisibilityFacets } from "@/features/aeo/report-queries";
import { Badge } from "@/shared/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Button } from "@/shared/components/ui/button";
import type { BrandVoiceCopy } from "@/features/aeo/lib/brand-voice";

/**
 * Link-driven filters shared by every AEO report page.
 *
 * Server-rendered on purpose: the filter state lives in the URL, so a filtered
 * view is shareable, bookmarkable and survives a reload — and a link from one
 * report into another can carry the user's context instead of dropping it.
 */
export function FilterBar({
  basePath,
  filters,
  facets,
  show = ["model", "topic", "entity", "owned"],
  voice,
}: {
  basePath: string;
  filters: AnalyticsFilters;
  facets: VisibilityFacets;
  /** Workspace wording for the tracked brand. */
  voice: BrandVoiceCopy;
  show?: Array<"model" | "topic" | "entity" | "owned">;
}) {
  type ActiveChip = { key: keyof AnalyticsFilters; label: string };
  const active: ActiveChip[] = [];
  if (filters.model) active.push({ key: "model", label: `Engine: ${filters.model}` });
  if (filters.topic) active.push({ key: "topic", label: `Topic: ${filters.topic}` });
  if (filters.entity) {
    const label =
      facets.entities.find((e) => e.entityId === filters.entity)?.label ?? filters.entity;
    active.push({ key: "entity", label: `Brand: ${label}` });
  }
  if (filters.owned) {
    active.push({
      key: "owned",
      label: filters.owned === "owned" ? voice.filterOption : "Competitors only",
    });
  }

  function renderPicker({
    label,
    param,
    options,
  }: {
    label: string;
    param: keyof AnalyticsFilters;
    options: Array<{ value: string; label: string }>;
  }) {
    if (options.length === 0) return null;
    const current = filters[param];
    return (
      <DropdownMenu key={param}>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant={current ? "default" : "outline"}>
            {label}
            {current ? <span className="ml-1 opacity-80">·1</span> : null}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 overflow-y-auto">
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href={filterHref(basePath, filters, { [param]: undefined })}>Any</Link>
          </DropdownMenuItem>
          {options.map((o) => (
            <DropdownMenuItem key={o.value} asChild>
              <Link href={filterHref(basePath, filters, { [param]: o.value })}>
                {o.label}
                {current === o.value ? " ✓" : ""}
              </Link>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="report-filter-bar">
      {show.includes("model")
        ? renderPicker({
            label: "Engine",
            param: "model",
            options: facets.models.map((m) => ({ value: m, label: m })),
          })
        : null}
      {show.includes("topic")
        ? renderPicker({
            label: "Topic",
            param: "topic",
            options: facets.topics.map((t) => ({ value: t, label: t })),
          })
        : null}
      {show.includes("entity")
        ? renderPicker({
            label: "Brand",
            param: "entity",
            options: facets.entities.map((e) => ({
              value: e.entityId,
              label: e.isOwned ? `${e.label} (${voice.badge.toLowerCase()})` : e.label,
            })),
          })
        : null}
      {show.includes("owned")
        ? renderPicker({
            label: "Ownership",
            param: "owned",
            options: [
              { value: "owned", label: voice.filterOption },
              { value: "competitor", label: "Competitors only" },
            ],
          })
        : null}

      {active.length > 0 ? (
        <>
          {active.map((a) => (
            <Badge key={a.key} variant="secondary" className="gap-1 py-0.5 pl-2 pr-1">
              <span className="max-w-40 break-words">{a.label}</span>
              <Link
                href={filterHref(basePath, filters, { [a.key]: undefined })}
                aria-label={`Clear ${a.label}`}
                className="rounded-sm p-0.5 hover:bg-muted"
              >
                <XIcon className="size-3" strokeWidth={2} />
              </Link>
            </Badge>
          ))}
          <Link
            href={filterHref(basePath, filters, {
              model: undefined,
              topic: undefined,
              entity: undefined,
              owned: undefined,
              queryId: undefined,
            })}
            className="text-xs font-medium text-primary hover:underline"
          >
            Clear all
          </Link>
        </>
      ) : null}
    </div>
  );
}
