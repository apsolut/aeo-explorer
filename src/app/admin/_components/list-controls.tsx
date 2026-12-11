import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";

import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";
import { pageRange } from "../_lib/list-params";

/** Shared look for native <select> filters (native = works without JS, mobile friendly). */
export const selectClass =
  "h-10 min-w-0 max-w-full rounded-lg border border-input bg-transparent px-3 text-sm text-foreground focus-ring dark:bg-input/30";

export interface HiddenField {
  name: string;
  value: string | number | null | undefined;
}

/**
 * GET filter form for one list. Submitting always lands on page 1 of that list
 * (its page param is simply not included), while hidden fields carry the other
 * lists' state so filtering one list never resets the other.
 */
export function FilterForm({
  hidden,
  children,
  label,
}: {
  hidden: HiddenField[];
  children: React.ReactNode;
  label: string;
}) {
  return (
    <search>
      <form
        method="get"
        action="/admin"
        aria-label={label}
        className="flex flex-wrap items-end gap-2"
      >
        {hidden
          .filter((h) => h.value !== null && h.value !== undefined && String(h.value) !== "")
          .map((h) => (
            <input key={h.name} type="hidden" name={h.name} value={String(h.value)} />
          ))}
        {children}
        <Button type="submit" variant="outline" className="h-10">
          Apply
        </Button>
      </form>
    </search>
  );
}

export function SearchField({
  name,
  defaultValue,
  placeholder,
  label,
}: {
  name: string;
  defaultValue: string;
  placeholder: string;
  label: string;
}) {
  return (
    <div className="relative w-full min-w-0 sm:w-72">
      <label htmlFor={`filter-${name}`} className="sr-only">
        {label}
      </label>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <input
        id={`filter-${name}`}
        type="search"
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder}
        maxLength={100}
        className="h-10 w-full min-w-0 rounded-lg border border-input bg-transparent pr-3 pl-10 text-sm placeholder:text-muted-foreground focus-ring dark:bg-input/30"
      />
    </div>
  );
}

export function SelectField({
  name,
  defaultValue,
  label,
  options,
}: {
  name: string;
  defaultValue: string;
  label: string;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <div className="flex min-w-0 max-w-full flex-col gap-1">
      <label htmlFor={`filter-${name}`} className="sr-only">
        {label}
      </label>
      <select id={`filter-${name}`} name={name} defaultValue={defaultValue} className={selectClass}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function PageLink({
  href,
  disabled,
  children,
  rel,
}: {
  href: string;
  disabled: boolean;
  children: React.ReactNode;
  rel: "prev" | "next";
}) {
  const cls =
    "inline-flex min-h-9 items-center gap-1 rounded-full border px-3.5 text-sm font-semibold focus-ring";
  if (disabled) {
    return (
      <span aria-disabled="true" className={cn(cls, "border-border text-muted-foreground/60")}>
        {children}
      </span>
    );
  }
  return (
    <Link
      href={href}
      rel={rel}
      className={cn(cls, "border-border text-foreground transition-colors hover:bg-muted")}
    >
      {children}
    </Link>
  );
}

/**
 * "Showing X–Y of Z <noun>" + Prev / Page N of M / Next. Server-rendered links,
 * so paging works without JS and every active filter is kept in the href.
 */
export function Pagination({
  page,
  pageSize,
  total,
  totalPages,
  noun,
  prevHref,
  nextHref,
  extra,
}: {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  noun: string;
  prevHref: string;
  nextHref: string;
  extra?: React.ReactNode;
}) {
  const { from, to } = pageRange(page, pageSize, total);
  const fmt = (n: number) => n.toLocaleString("en-US");
  return (
    <nav
      aria-label={`${noun[0]?.toUpperCase()}${noun.slice(1)} pages`}
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-5 py-3"
    >
      <p className="text-[13px] tabular-nums text-muted-foreground" aria-live="polite">
        {total === 0
          ? `Showing 0 of 0 ${noun}`
          : `Showing ${fmt(from)}–${fmt(to)} of ${fmt(total)} ${noun}`}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {extra}
        <PageLink href={prevHref} disabled={page <= 1} rel="prev">
          <ChevronLeft aria-hidden="true" className="size-4" />
          Prev
        </PageLink>
        <span className="px-1 text-[13px] font-semibold tabular-nums">
          Page {fmt(page)} of {fmt(totalPages)}
        </span>
        <PageLink href={nextHref} disabled={page >= totalPages} rel="next">
          Next
          <ChevronRight aria-hidden="true" className="size-4" />
        </PageLink>
      </div>
    </nav>
  );
}
