/**
 * Citation URL extraction.
 *
 * aeoCitations.citationUrl existed in the schema from day one and every insert
 * site wrote a hardcoded null, so the column was 100% empty and no UI could
 * read it. These helpers recover the URL an engine actually leaned on when it
 * mentioned a brand, which is what turns "you were mentioned" into "go earn a
 * mention here".
 *
 * Pure and client-safe: no db, no server-only imports (unit-tested directly).
 */

/** Markdown links first, then bare URLs; positions are kept for proximity scoring. */
const MARKDOWN_LINK = /\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/gi;
const BARE_URL = /https?:\/\/[^\s<>"')\]]+/gi;

export interface FoundUrl {
  url: string;
  /** Character offset of the URL in the source text. */
  index: number;
}

/** Strip trailing punctuation a sentence leaves glued to a URL. */
function tidy(url: string): string {
  return url.replace(/[.,;:!?]+$/, "").replace(/\)+$/, "");
}

/** Hostname without "www.", or "" when the value isn't a usable URL. */
export function hostOf(url: string): string {
  try {
    return new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

/** Every URL in the text, de-duplicated by URL, keeping the earliest position. */
export function extractUrls(text: string): FoundUrl[] {
  if (!text) return [];
  const found = new Map<string, number>();

  for (const m of text.matchAll(MARKDOWN_LINK)) {
    const url = tidy(m[1] ?? "");
    if (url && !found.has(url)) found.set(url, m.index ?? 0);
  }
  for (const m of text.matchAll(BARE_URL)) {
    const url = tidy(m[0] ?? "");
    if (url && !found.has(url)) found.set(url, m.index ?? 0);
  }

  return Array.from(found, ([url, index]) => ({ url, index })).sort((a, b) => a.index - b.index);
}

export interface CitationMarker {
  /** The 1-based source number inside the brackets. */
  n: number;
  index: number;
  length: number;
}

/**
 * Numbered citation markers — the "[4]" a search-grounded engine leaves in
 * its prose. `[n](url)` markdown links are skipped (already resolvable), and
 * 3+ digit numbers are ignored: "[2024]" is a year in brackets, not source
 * two-thousand-and-twenty-four.
 */
const CITATION_MARKER = /\[(\d{1,2})\](?!\()/g;

export function findCitationMarkers(text: string): CitationMarker[] {
  if (!text) return [];
  const out: CitationMarker[] = [];
  for (const m of text.matchAll(CITATION_MARKER)) {
    const n = Number(m[1]);
    if (n < 1) continue;
    out.push({ n, index: m.index ?? 0, length: m[0].length });
  }
  return out;
}

/** "Acme Corp." → "acmecorp" — for loose matching against hosts and paths. */
function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * A URL split into its meaningful name parts: host labels (minus the public
 * suffix noise) and path/query words. Matching against these instead of the
 * whole string keeps "Ada" from matching "canada".
 */
function urlSegments(url: string): string[] {
  const host = hostOf(url);
  const rest = url.replace(/^https?:\/\/[^/]*/i, "");
  return [...host.split("."), ...rest.split(/[^a-zA-Z0-9]+/)].map(normalizeToken).filter(Boolean);
}

/**
 * The URL most plausibly backing a mention of `entity`, in confidence order:
 *   1. same domain as the entity's own website  — unambiguous
 *   2. entity name/alias appears in host or path — strong
 *   3. the URL physically nearest the mention    — the "cited right here" case
 * Returns null when the answer contains no URLs, rather than guessing.
 */
export function pickCitationUrl(
  text: string,
  entity: { name?: string | null; aliases?: string[]; website?: string | null },
): string | null {
  const urls = extractUrls(text);
  if (urls.length === 0) return null;

  const site = entity.website ? hostOf(entity.website) : "";
  if (site) {
    const exact = urls.find((u) => {
      const host = hostOf(u.url);
      return host === site || host.endsWith(`.${site}`);
    });
    if (exact) return exact.url;
  }

  const tokens = [entity.name, ...(entity.aliases ?? [])]
    .filter((t): t is string => !!t && t.trim().length >= 3)
    .map(normalizeToken)
    .filter(Boolean);

  if (tokens.length > 0) {
    // Match against URL *segments*, not the flattened string: a substring test
    // attributes https://en.wikipedia.org/wiki/Canada to a brand called "Ada"
    // ("c-an-ADA"), which would present an unrelated third-party page as that
    // brand's cited source.
    const byToken = urls.find((u) => {
      const segments = urlSegments(u.url);
      return tokens.some((t) => segments.includes(t));
    });
    if (byToken) return byToken.url;
  }

  // Proximity: the first place the brand is named, then the closest URL to it.
  const lower = text.toLowerCase();
  let mentionAt = -1;
  for (const raw of [entity.name, ...(entity.aliases ?? [])]) {
    if (!raw) continue;
    const at = lower.indexOf(String(raw).toLowerCase());
    if (at >= 0 && (mentionAt < 0 || at < mentionAt)) mentionAt = at;
  }
  if (mentionAt < 0) return null;

  let best: FoundUrl | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const u of urls) {
    const distance = Math.abs(u.index - mentionAt);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = u;
    }
  }
  return best?.url ?? null;
}
