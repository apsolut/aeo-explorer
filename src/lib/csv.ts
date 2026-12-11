/**
 * THE CSV serialiser — one implementation for the analytics report exports
 * (features/aeo re-exports this) AND the lifecycle archive bundle.
 *
 * Lives in lib/ because lib/lifecycle must not import from features/ (layering
 * rule). There used to be a second, private serialiser in lifecycle with a
 * comment claiming its inputs were "structured records" needing no formula
 * guard. That was wrong: the archive exports model-generated free text
 * verbatim (aeo_llm_responses.responseText, citation snippets), which is
 * exactly the CSV-injection surface. One serialiser, one set of rules.
 *
 * Pure and client-safe.
 */

/** Leading characters Excel/Sheets treat as the start of a formula. */
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();

  // Numbers and booleans can't carry a formula, and guarding them would turn
  // every negative delta into text — the export's most-sorted column.
  if (typeof value === "number" || typeof value === "boolean") return String(value);

  const text = typeof value === "object" ? JSON.stringify(value) : String(value);

  // Neutralise formulas before quoting: a text cell starting =, +, - or @ is
  // executed on open by Excel and Sheets. The apostrophe keeps the value
  // readable while forcing text interpretation.
  const safe = FORMULA_PREFIX.test(text) ? `'${text}` : text;

  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/**
 * Rows → CSV. Column order follows `headers` when given, otherwise the keys of
 * the first row; passing headers explicitly keeps the export stable when rows
 * happen to be empty.
 */
export function toCsv(rows: Array<Record<string, unknown>>, headers?: string[]): string {
  const cols = headers ?? (rows.length > 0 ? Object.keys(rows[0] as Record<string, unknown>) : []);
  if (cols.length === 0) return "";
  const lines = [cols.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(cols.map((c) => csvCell(row[c])).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

/**
 * UTF-8 byte-order mark prefix. Excel needs it to read a UTF-8 comma CSV with
 * non-ASCII brand names correctly — this single character is the whole "opens
 * cleanly in Excel/Sheets/Numbers" story (no XLSX dependency, no semicolon
 * variant). Applied at the response/zip boundary; toCsv itself stays BOM-free
 * so tests and concatenation don't trip over it.
 */
export function withBom(csv: string): string {
  // Explicit escape, never a literal char: an invisible U+FEFF in source is one
  // formatter/copy-paste away from silently vanishing.
  return `﻿${csv}`;
}

/** Filename-safe slug for the Content-Disposition header (UTC-dated: users
 * accumulate exports, and "export (7).csv" is a real complaint theme). */
export function exportFilename(
  dataset: string,
  orgSlug: string,
  rangeKey: string,
  now: Date = new Date(),
): string {
  const safe = (s: string) =>
    String(s)
      .replace(/[^a-z0-9-]+/gi, "-")
      .replace(/^-+|-+$/g, "");
  const date = now.toISOString().slice(0, 10);
  return `${safe(orgSlug)}-${safe(dataset)}-${safe(rangeKey)}-${date}.csv`;
}
