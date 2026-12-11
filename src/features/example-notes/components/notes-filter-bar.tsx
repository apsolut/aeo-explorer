"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { categoryLabel } from "@/features/example-notes/constants";
import type { NoteCategory } from "@/lib/db/schema";
import { SectionHeading } from "@/shared/components";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

export interface NotesFilterState {
  category?: NoteCategory;
  tag?: string;
  q?: string;
}

/**
 * Notes filter toolbar. All filtering is server-side: every control rewrites
 * the URL query (router.replace) and the page re-queries org-scoped — the list
 * is never filtered on the client.
 */
export function NotesFilterBar({
  facets,
  filter,
  totalCount,
  shownCount,
}: {
  facets: { categories: NoteCategory[]; tags: string[] };
  filter: NotesFilterState;
  totalCount: number;
  shownCount: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const [qDraft, setQDraft] = useState(filter.q ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const active = Boolean(filter.category || filter.tag || filter.q);

  function navigate(next: NotesFilterState) {
    const merged = { ...filter, ...next };
    const params = new URLSearchParams();
    if (merged.category) params.set("category", merged.category);
    if (merged.tag) params.set("tag", merged.tag);
    if (merged.q) params.set("q", merged.q);
    const qs = params.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  function onSearch(value: string) {
    setQDraft(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => navigate({ q: value.trim() || undefined }), 250);
  }

  function clearAll() {
    if (timer.current) clearTimeout(timer.current); // don't let a pending search revert the clear
    setQDraft("");
    startTransition(() => router.replace(pathname, { scroll: false }));
  }

  // Cancel any pending debounce if we unmount mid-window (no stray router.replace).
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return (
    <div className="flex flex-col gap-2.5">
      <SectionHeading
        title="All notes"
        action={
          <>
            <Select
              value={filter.category ?? "all"}
              onValueChange={(v) =>
                navigate({ category: v === "all" ? undefined : (v as NoteCategory) })
              }
            >
              <SelectTrigger size="sm" className="w-[150px]" aria-label="Filter by category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All categories</SelectItem>
                {facets.categories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {categoryLabel(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="search"
              aria-label="Search notes"
              value={qDraft}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Search notes…"
              className="w-44"
            />
          </>
        }
      />

      {facets.tags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 px-0.5">
          {facets.tags.map((t) => {
            const on = filter.tag === t;
            return (
              <Badge key={t} asChild variant={on ? "default" : "secondary"}>
                <button
                  type="button"
                  aria-pressed={on}
                  className="cursor-pointer"
                  onClick={() => navigate({ tag: on ? undefined : t })}
                >
                  {t}
                </button>
              </Badge>
            );
          })}
        </div>
      ) : null}

      {active ? (
        <div className="flex items-center gap-2 px-0.5 text-xs text-muted-foreground">
          <span>
            Showing {shownCount} of {totalCount}
          </span>
          <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={clearAll}>
            Clear all
          </Button>
        </div>
      ) : null}
    </div>
  );
}
