/**
 * URL param parsing + href building for the Platform dashboard's paginated,
 * filterable lists (Directory users/workspaces, Background jobs).
 *
 * Pure module (no DB, no "server-only") so it is unit-testable and safe to
 * import from client components. Every parser is defensive: unknown values fall
 * back to the default instead of throwing, so a hand-edited URL never 500s.
 *
 * Param names are namespaced per list so the two Directory lists page
 * independently:
 *   jobs:       status, type, q,            size,  page
 *   workspaces: oq,     ofilter,                   opage
 *   users:      uq,     ufilter,                   upage
 */

export type SearchParamValue = string | string[] | undefined;
export type SearchParamsRecord = Record<string, SearchParamValue>;

/** First value of a (possibly repeated) search param, trimmed. */
export function firstParam(value: SearchParamValue): string {
  const v = Array.isArray(value) ? value[0] : value;
  return (v ?? "").trim();
}

/** Upper bound for a requested page; anything larger is treated as this. */
export const MAX_PAGE = 100_000;
/** Longest accepted search text (longer input is cut, not rejected). */
export const MAX_SEARCH_LENGTH = 100;

/**
 * Parse a 1-based page param. Missing, non-numeric, zero, negative, fractional
 * junk ("2abc") → 1. Values above MAX_PAGE → MAX_PAGE. Range clamping against
 * the real total happens later, in the query (see clampPage).
 */
export function parsePageParam(value: SearchParamValue): number {
  const raw = firstParam(value);
  if (!/^\d+$/.test(raw)) return 1;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, MAX_PAGE);
}

/** Clamp a requested page into [1, totalPages] (totalPages is at least 1). */
export function clampPage(requested: number, total: number, pageSize: number): number {
  const totalPages = pageCount(total, pageSize);
  const page = Number.isFinite(requested) ? Math.floor(requested) : 1;
  return Math.min(Math.max(page, 1), totalPages);
}

/** Number of pages for a total (at least 1, so "Page 1 of 1" on empty lists). */
export function pageCount(total: number, pageSize: number): number {
  if (pageSize < 1) return 1;
  return Math.max(1, Math.ceil(Math.max(total, 0) / pageSize));
}

/** 1-based "Showing X–Y of Z" bounds for the current page. */
export function pageRange(
  page: number,
  pageSize: number,
  total: number,
): { from: number; to: number } {
  if (total <= 0) return { from: 0, to: 0 };
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return { from, to };
}

/** Trimmed, length-capped search text ("" = no search). */
export function parseSearchParam(value: SearchParamValue): string {
  return firstParam(value).slice(0, MAX_SEARCH_LENGTH);
}

/** One of a fixed set of values, else null. */
export function parseEnumParam<T extends string>(
  value: SearchParamValue,
  allowed: readonly T[],
): T | null {
  const v = firstParam(value);
  return (allowed as readonly string[]).includes(v) ? (v as T) : null;
}

export const JOB_PAGE_SIZES = [25, 50, 100] as const;
export type JobPageSize = (typeof JOB_PAGE_SIZES)[number];
export const DEFAULT_JOB_PAGE_SIZE: JobPageSize = 25;
export const DIRECTORY_PAGE_SIZE = 20;

/** Jobs page size: 25 / 50 / 100, anything else → 25. */
export function parseJobPageSize(value: SearchParamValue): JobPageSize {
  const n = Number.parseInt(firstParam(value), 10);
  return (JOB_PAGE_SIZES as readonly number[]).includes(n)
    ? (n as JobPageSize)
    : DEFAULT_JOB_PAGE_SIZE;
}

/**
 * Job type filter: free text (types are defined in code), restricted to a safe
 * charset and length so junk never reaches the query. "" = all types.
 */
export function parseJobTypeParam(value: SearchParamValue): string {
  const v = firstParam(value);
  return /^[A-Za-z0-9._:-]{1,100}$/.test(v) ? v : "";
}

export const USER_FILTERS = ["all", "admins", "standard", "verified", "unverified"] as const;
export type UserFilter = (typeof USER_FILTERS)[number];
export const USER_FILTER_LABELS: Record<UserFilter, string> = {
  all: "All users",
  admins: "Platform admins",
  standard: "Standard users",
  verified: "Verified email",
  unverified: "Unverified email",
};

export const WORKSPACE_FILTERS = ["all", "protected", "standard", "members", "empty"] as const;
export type WorkspaceFilter = (typeof WORKSPACE_FILTERS)[number];
export const WORKSPACE_FILTER_LABELS: Record<WorkspaceFilter, string> = {
  all: "All workspaces",
  protected: "Showcase & protected",
  standard: "Standard",
  members: "Has members",
  empty: "No members",
};

export function parseUserFilter(value: SearchParamValue): UserFilter {
  return parseEnumParam(value, USER_FILTERS) ?? "all";
}

export function parseWorkspaceFilter(value: SearchParamValue): WorkspaceFilter {
  return parseEnumParam(value, WORKSPACE_FILTERS) ?? "all";
}

/**
 * Build /admin?… from a param map. Empty, null and undefined values are
 * dropped, and page params equal to "1" are dropped, so URLs stay short.
 */
export function adminHref(params: Record<string, string | number | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined) continue;
    const s = String(v);
    if (s === "") continue;
    if ((k === "page" || k === "opage" || k === "upage") && s === "1") continue;
    if (k === "size" && s === String(DEFAULT_JOB_PAGE_SIZE)) continue;
    sp.set(k, s);
  }
  const qs = sp.toString();
  return qs ? `/admin?${qs}` : "/admin";
}
