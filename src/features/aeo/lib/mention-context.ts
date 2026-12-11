/**
 * Mention positions, context snippets and highlight segmentation.
 *
 * `detect.ts` answers "was the brand named?" as a boolean, which is all the
 * visibility score needs — but a human reading the evidence needs WHERE: the
 * sentence around the mention, how early in the answer it landed, and whether
 * the brand led the list or trailed it. The offsets were always computable
 * (citation-urls.ts even computed some and threw them away); this module keeps
 * them.
 *
 * Pure and client-safe: no db, no env, no React — unit-tested directly, and
 * usable both at persist time (context snippets for aeo_citations.snippet) and
 * at render time (highlighting stored answers, including historic rows).
 *
 * Boundary semantics MUST stay identical to detect.termAppearsIn: a term
 * matches only with a non-alphanumeric on both sides, and case-sensitive
 * entities match against the original capitalisation. If the two ever
 * disagree, the UI would highlight text the score didn't count (or vice
 * versa) — the exact credibility bug this product exists to avoid.
 */

export interface EntityTerms {
  entityId: string;
  /** Primary name first, then aliases — order decides nothing, position does. */
  terms: string[];
  matchCaseSensitive?: boolean;
  isOwned?: boolean;
}

export interface MentionMatch {
  entityId: string;
  /** The exact term that matched, as it appears in the text. */
  term: string;
  index: number;
  length: number;
  isOwned: boolean;
}

export interface EntityMentionStats {
  entityId: string;
  isOwned: boolean;
  count: number;
  firstIndex: number;
  /** 0–100: how far into the answer the first mention lands. Early = prominent. */
  positionPct: number;
  /** 1-based order of first appearance among all entities found in this text. */
  rank: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Every occurrence of every term, sorted by position, overlaps collapsed.
 * Overlaps keep the earliest match, longest term on a tie — so "Claude Code"
 * wins over "Claude" at the same offset and the highlight covers the full name.
 */
export function findMentions(text: string, entities: EntityTerms[]): MentionMatch[] {
  if (!text || entities.length === 0) return [];
  const raw: MentionMatch[] = [];

  for (const e of entities) {
    for (const term of e.terms) {
      const t = String(term ?? "").trim();
      if (t.length < 2) continue; // same trivial-match guard as termAppearsIn
      const re = new RegExp(
        `(?<![A-Za-z0-9])${escapeRe(t)}(?![A-Za-z0-9])`,
        e.matchCaseSensitive ? "g" : "gi",
      );
      for (const m of text.matchAll(re)) {
        raw.push({
          entityId: e.entityId,
          term: m[0],
          index: m.index ?? 0,
          length: m[0].length,
          isOwned: !!e.isOwned,
        });
      }
    }
  }

  raw.sort((a, b) => a.index - b.index || b.length - a.length);
  const out: MentionMatch[] = [];
  let coveredTo = -1;
  for (const m of raw) {
    if (m.index < coveredTo) continue; // inside a match we already kept
    out.push(m);
    coveredTo = m.index + m.length;
  }
  return out;
}

/**
 * Per-entity prominence: count, first position, and 1-based rank by order of
 * first appearance. "Ranked 3rd of 5 brands" is the sentence a marketer
 * actually says out loud; the boolean never could.
 */
export function mentionStats(text: string, entities: EntityTerms[]): EntityMentionStats[] {
  const matches = findMentions(text, entities);
  if (matches.length === 0) return [];
  const byEntity = new Map<string, { first: MentionMatch; count: number }>();
  for (const m of matches) {
    const cur = byEntity.get(m.entityId);
    if (cur) cur.count += 1;
    else byEntity.set(m.entityId, { first: m, count: 1 });
  }
  const len = Math.max(text.length, 1);
  return Array.from(byEntity.values())
    .sort((a, b) => a.first.index - b.first.index)
    .map(({ first, count }, i) => ({
      entityId: first.entityId,
      isOwned: first.isOwned,
      count,
      firstIndex: first.index,
      positionPct: Math.min(100, Math.round((first.index / len) * 100)),
      rank: i + 1,
    }));
}

/** Default half-window: enough for the surrounding sentence, small enough to scan. */
export const SNIPPET_RADIUS = 200;

/**
 * A window of the answer centred on the first mention, trimmed to word
 * boundaries with ellipses where text was cut. Falls back to the leading
 * 2×radius characters when nothing matched — a citation row is still written
 * for `mr.mention` upgrades where alias detection found no offset, and an
 * empty snippet there would read as "no evidence".
 */
export function contextSnippet(
  text: string,
  entities: EntityTerms[],
  radius: number = SNIPPET_RADIUS,
): string {
  const src = String(text ?? "").trim();
  if (!src) return "";
  const first = findMentions(src, entities)[0];
  if (!first) {
    if (src.length <= radius * 2) return src;
    return `${trimToWord(src.slice(0, radius * 2), "end")}…`;
  }

  const start = Math.max(0, first.index - radius);
  const end = Math.min(src.length, first.index + first.length + radius);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < src.length ? "…" : "";
  let body = src.slice(start, end);
  if (start > 0) body = trimToWord(body, "start");
  if (end < src.length) body = trimToWord(body, "end");
  return `${prefix}${body}${suffix}`;
}

/** Drop the cut-off partial word at one edge of a slice. */
function trimToWord(s: string, edge: "start" | "end"): string {
  if (edge === "start") {
    const at = s.search(/\s/);
    return at > 0 && at < 30 ? s.slice(at + 1) : s;
  }
  const at = s.lastIndexOf(" ");
  return at > s.length - 30 && at > 0 ? s.slice(0, at) : s;
}

export interface TextSegment {
  text: string;
  /** Present when this segment is a brand mention to highlight. */
  match?: MentionMatch;
}

/**
 * The text split into plain/highlighted segments, in order, lossless. Exists
 * so React can render highlights from data instead of dangerouslySetInnerHTML
 * — answers are untrusted LLM output and must never reach innerHTML.
 */
export function segmentByMentions(text: string, entities: EntityTerms[]): TextSegment[] {
  const src = String(text ?? "");
  if (!src) return [];
  const matches = findMentions(src, entities);
  if (matches.length === 0) return [{ text: src }];
  const out: TextSegment[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.index > cursor) out.push({ text: src.slice(cursor, m.index) });
    out.push({ text: src.slice(m.index, m.index + m.length), match: m });
    cursor = m.index + m.length;
  }
  if (cursor < src.length) out.push({ text: src.slice(cursor) });
  return out;
}

/** Tracked-competitor rows (name + aliases) → the shape every function here takes. */
export function entityTermsOf(
  comps: Array<{
    entityId: string;
    name: string;
    aliases?: string[] | null;
    matchCaseSensitive?: boolean | null;
    isOwned?: boolean | null;
  }>,
): EntityTerms[] {
  return comps.map((c) => ({
    entityId: c.entityId,
    terms: [c.name, ...(c.aliases ?? [])].filter((t): t is string => !!t && t.trim().length > 0),
    matchCaseSensitive: !!c.matchCaseSensitive,
    isOwned: !!c.isOwned,
  }));
}
