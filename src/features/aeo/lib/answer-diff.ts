/**
 * Word-level and source-URL diffs for comparing two answers of one prompt.
 *
 * The compare view can diff every engine on each toggle. A full alignment
 * table is n*m in both time and memory, which freezes the tab once an answer
 * runs to a few thousand words, so past the cap we show the two texts whole
 * instead of aligning them.
 *
 * Segments are whitespace-normalized words joined by single spaces, with
 * adjacent edits of the same kind merged. Callers put one space between
 * segments: the space belongs to neither the removed word nor the added one.
 *
 * Pure and client-safe: no db, no server-only imports (unit-tested directly).
 */

import { extractUrls } from "./citation-urls";

export type DiffKind = "same" | "added" | "removed";

export interface DiffSegment {
  text: string;
  kind: DiffKind;
}

export interface UrlDiff {
  added: string[];
  removed: string[];
  kept: string[];
}

/**
 * Answers longer than this are essays, not snippets. Aligning them allocates
 * a multi-megabyte table on the UI thread; the coarse pair stays responsive.
 */
const TOKEN_CAP = 2500;

function tokensOf(text: string): string[] {
  if (!text) return [];
  return text.split(/\s+/).filter((token) => token.length > 0);
}

function sameTokens(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Classic LCS walk. On a tie, drop the old token before taking the new one so
 * a replacement reads as removed-then-added instead of interleaving.
 */
function align(a: string[], b: string[]): DiffSegment[] {
  const n = a.length;
  const m = b.length;
  const stride = m + 1;
  const dp = new Uint16Array((n + 1) * stride);

  for (let i = n - 1; i >= 0; i--) {
    const row = i * stride;
    const next = row + stride;
    const token = a[i];
    for (let j = m - 1; j >= 0; j--) {
      const down = dp[next + j] ?? 0;
      const across = dp[row + j + 1] ?? 0;
      dp[row + j] =
        token !== undefined && token === b[j]
          ? (dp[next + j + 1] ?? 0) + 1
          : Math.max(down, across);
    }
  }

  const parts: DiffSegment[] = [];
  const push = (kind: DiffKind, token: string) => {
    const last = parts[parts.length - 1];
    if (last && last.kind === kind) last.text += ` ${token}`;
    else parts.push({ text: token, kind });
  };

  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    const left = a[i];
    const right = b[j];
    if (left === undefined || right === undefined) break;
    if (left === right) {
      push("same", left);
      i++;
      j++;
    } else if ((dp[(i + 1) * stride + j] ?? 0) >= (dp[i * stride + j + 1] ?? 0)) {
      push("removed", left);
      i++;
    } else {
      push("added", right);
      j++;
    }
  }
  while (i < n) {
    const left = a[i];
    if (left === undefined) break;
    push("removed", left);
    i++;
  }
  while (j < m) {
    const right = b[j];
    if (right === undefined) break;
    push("added", right);
    j++;
  }
  return parts;
}

export function diffWords(a: string, b: string): DiffSegment[] {
  const ta = tokensOf(a);
  const tb = tokensOf(b);

  // Equality is O(n) and needs no table, including past the cap. Two answers
  // that did not change should stay one segment, not a fake delete-and-insert.
  if (sameTokens(ta, tb)) {
    return [{ text: a === b ? a : ta.join(" "), kind: "same" }];
  }

  if (ta.length > TOKEN_CAP || tb.length > TOKEN_CAP) {
    return [
      { text: a, kind: "removed" },
      { text: b, kind: "added" },
    ];
  }

  return align(ta, tb);
}

/** Exact-URL set difference. Order follows the text each URL was taken from. */
export function diffUrls(a: string, b: string): UrlDiff {
  const aUrls = extractUrls(a).map((found) => found.url);
  const bUrls = extractUrls(b).map((found) => found.url);
  const aSet = new Set(aUrls);
  const bSet = new Set(bUrls);
  return {
    added: bUrls.filter((url) => !aSet.has(url)),
    removed: aUrls.filter((url) => !bSet.has(url)),
    kept: aUrls.filter((url) => bSet.has(url)),
  };
}
