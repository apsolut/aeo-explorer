import { extractUrls, findCitationMarkers, hostOf } from "../lib/citation-urls";
import {
  type EntityMentionStats,
  type EntityTerms,
  findMentions,
  mentionStats,
} from "../lib/mention-context";

/**
 * The answer reading kit: highlighted verbatim text, mention chips, the
 * "mentioned instead" callout and a cited-sources footer.
 *
 * All server-renderable (no hooks): highlighting is data → elements via
 * segmentByMentions, never innerHTML — answers are untrusted LLM output.
 * Everything here is computed at render time from the stored responseText, so
 * it works for every historic run, not only rows written after tonight.
 */

const OWNED_MARK = "rounded-sm bg-primary/15 px-0.5 font-medium text-primary";
const RIVAL_MARK = "rounded-sm bg-amber-500/15 px-0.5 text-foreground";

/** Display label for an entityId, from the tracked-competitor list. */
export function entityLabel(
  entityId: string,
  comps: Array<{ entityId: string; name: string }>,
): string {
  return (
    comps.find((c) => c.entityId === entityId)?.name ??
    entityId.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

type Span =
  | { kind: "url"; start: number; end: number; url: string }
  | { kind: "mention"; start: number; end: number; isOwned: boolean; term: string }
  | { kind: "marker"; start: number; end: number; n: number };

/**
 * URLs and brand mentions as one ordered, non-overlapping list.
 *
 * URLs win every overlap: brand names live inside their own URLs constantly
 * ("https://acme.com/docs"), and marking the name there both reads as noise
 * and splits the link into fragments that no longer resolve.
 */
function spansOf(text: string, entities: EntityTerms[]): Span[] {
  const urls: Span[] = [];
  let cursor = 0;
  for (const u of extractUrls(text)) {
    const at = text.indexOf(u.url, cursor);
    if (at < 0) continue;
    urls.push({ kind: "url", start: at, end: at + u.url.length, url: u.url });
    cursor = at + u.url.length;
  }
  const outsideUrls = (start: number, end: number) =>
    !urls.some((u) => start < u.end && end > u.start);

  const mentions: Span[] = findMentions(text, entities)
    .filter((m) => outsideUrls(m.index, m.index + m.length))
    .map((m) => ({
      kind: "mention" as const,
      start: m.index,
      end: m.index + m.length,
      isOwned: m.isOwned,
      term: m.term,
    }));

  const markers: Span[] = findCitationMarkers(text)
    .filter((m) => outsideUrls(m.index, m.index + m.length))
    .map((m) => ({
      kind: "marker" as const,
      start: m.index,
      end: m.index + m.length,
      n: m.n,
    }));

  return [...urls, ...mentions, ...markers].sort((a, b) => a.start - b.start);
}

/**
 * Verbatim answer text with every tracked-brand mention wrapped in <mark> and
 * every URL turned into a working link. The exact text the engine produced —
 * nothing summarized, nothing reordered.
 */
/**
 * One text run → nodes with mentions marked and URLs linked. The single
 * implementation behind both the plain and the markdown-formatted answer
 * views, so the two can never disagree about what counts as a mention.
 */
export function renderAnswerRun(
  text: string,
  entities: EntityTerms[],
  keyPrefix = "",
  /**
   * The FULL answer's URLs in order of appearance: "[4]" resolves to the 4th.
   * Search-grounded engines append their sources as an ordered list, so
   * position IS the mapping. A marker with no nth URL renders as a muted
   * superscript with an honest tooltip instead of a dead link.
   */
  markerUrls?: string[],
): React.ReactNode[] {
  const spans = spansOf(text, entities);
  const out: React.ReactNode[] = [];
  let cursor = 0;
  for (const s of spans) {
    if (s.start > cursor) out.push(text.slice(cursor, s.start));
    const body = text.slice(s.start, s.end);
    if (s.kind === "url") {
      out.push(
        <a
          key={`${keyPrefix}${s.start}`}
          href={s.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="break-all text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
        >
          {body}
        </a>,
      );
    } else if (s.kind === "mention") {
      out.push(
        <mark
          key={`${keyPrefix}${s.start}`}
          className={s.isOwned ? OWNED_MARK : RIVAL_MARK}
          title={`Tracked brand: ${s.term}`}
        >
          {body}
        </mark>,
      );
    } else {
      const url = markerUrls?.[s.n - 1];
      out.push(
        url ? (
          <a
            key={`${keyPrefix}${s.start}`}
            href={url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            title={url}
            className="align-super text-[13px] leading-none font-semibold text-primary hover:underline"
          >
            {body}
          </a>
        ) : (
          <sup
            key={`${keyPrefix}${s.start}`}
            className="cursor-help text-[13px] leading-none text-muted-foreground"
            title={`The engine numbered this source [${s.n}] but did not include its link in the answer text.`}
          >
            {body}
          </sup>
        ),
      );
    }
    cursor = s.end;
  }
  if (cursor < text.length) out.push(text.slice(cursor));
  return out;
}

export function AnswerText({
  text,
  entities,
  className,
  inline = false,
  markerUrls,
}: {
  text: string;
  entities: EntityTerms[];
  className?: string;
  /** Render a <span> instead of <p> — for phrasing contexts like <summary>. */
  inline?: boolean;
  /** Ordered URLs of the FULL answer, when `text` is only a fragment of it. */
  markerUrls?: string[];
}) {
  const Tag = inline ? "span" : "p";
  if (!text) return <Tag className={className}>(empty answer)</Tag>;

  const urls = markerUrls ?? extractUrls(text).map((u) => u.url);
  return (
    <Tag className={className ?? "leading-snug break-words whitespace-pre-wrap text-foreground/90"}>
      {renderAnswerRun(text, entities, "", urls)}
    </Tag>
  );
}

/**
 * One chip per brand found in the answer: name, 1-based order of appearance,
 * repeat count. Owned brand leads and is emphasized. "Ranked #3 of 5" is the
 * sentence this row exists to let a human say.
 */
export function MentionChips({
  stats,
  comps,
  max = 8,
}: {
  stats: EntityMentionStats[];
  comps: Array<{ entityId: string; name: string }>;
  max?: number;
}) {
  if (stats.length === 0) return null;
  const ordered = [...stats].sort(
    (a, b) => Number(b.isOwned) - Number(a.isOwned) || a.rank - b.rank,
  );
  const shown = ordered.slice(0, max);
  const overflow = ordered.length - shown.length;
  return (
    <span className="inline-flex flex-wrap items-center gap-1" aria-label="Brands in this answer">
      {shown.map((s) => (
        <span
          key={s.entityId}
          className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0 text-xs leading-4 ${
            s.isOwned
              ? "border-primary/30 bg-primary/10 font-medium text-primary"
              : "border-border bg-muted/40 text-muted-foreground"
          }`}
          title={`First named at ${s.positionPct}% into the answer`}
        >
          {entityLabel(s.entityId, comps)}
          <span className="tabular-nums opacity-70">#{s.rank}</span>
          {s.count > 1 ? <span className="tabular-nums opacity-70">×{s.count}</span> : null}
        </span>
      ))}
      {overflow > 0 ? <span className="text-xs text-muted-foreground">+{overflow}</span> : null}
    </span>
  );
}

/**
 * On an answer that failed to name the brand: who got named instead, in order.
 * The single most actionable line on a losing answer — silence about rivals
 * would make "no mention" read as "no market", which is the opposite lesson.
 */
export function MentionedInstead({
  stats,
  comps,
}: {
  stats: EntityMentionStats[];
  comps: Array<{ entityId: string; name: string }>;
}) {
  const rivals = stats.filter((s) => !s.isOwned);
  if (rivals.length === 0) return null;
  return (
    <p className="text-xs text-muted-foreground">
      <span className="font-medium text-amber-600 dark:text-amber-500">Mentioned instead:</span>{" "}
      {rivals.map((s, i) => (
        <span key={s.entityId}>
          {i > 0 ? ", " : ""}
          {entityLabel(s.entityId, comps)} <span className="tabular-nums">#{s.rank}</span>
        </span>
      ))}
    </p>
  );
}

/**
 * The URLs the answer actually leaned on, as a compact footer: favicon, host,
 * outbound link. Extracted from the text at render time, so it also works for
 * every answer stored before citation-URL extraction shipped.
 */
export function AnswerSources({ text, max = 6 }: { text: string; max?: number }) {
  const urls = extractUrls(text || "");
  if (urls.length === 0) return null;
  const shown = urls.slice(0, max);
  return (
    <span
      className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
      aria-label={`Sources cited (${urls.length})`}
    >
      <span className="font-medium">Sources:</span>
      {shown.map((u) => {
        const host = hostOf(u.url);
        if (!host) return null;
        return (
          <a
            key={u.url}
            href={u.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
            title={u.url}
          >
            {/* Google's favicon proxy: no cookies, plain <img>, graceful 404. */}
            <img
              src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`}
              alt=""
              width={12}
              height={12}
              className="size-3 rounded-sm"
              loading="lazy"
            />
            {host}
          </a>
        );
      })}
      {urls.length > shown.length ? <span>+{urls.length - shown.length} more</span> : null}
    </span>
  );
}

/** One answer as paste-ready markdown — for the per-answer copy button. */
export function answerToMarkdown(a: {
  model: string;
  text: string;
  mention: boolean;
  stats?: EntityMentionStats[];
  comps?: Array<{ entityId: string; name: string }>;
}): string {
  const lines = [`## ${a.model}`, ""];
  const named = (a.stats ?? [])
    .map((s) => `${entityLabel(s.entityId, a.comps ?? [])} #${s.rank}`)
    .join(", ");
  lines.push(a.mention ? `**Mentioned**${named ? ` · ${named}` : ""}` : "**Not mentioned**");
  lines.push("", a.text.trim());
  const urls = extractUrls(a.text || "");
  if (urls.length > 0) {
    lines.push("", "**Sources cited:**");
    for (const u of urls) lines.push(`- ${u.url}`);
  }
  return lines.join("\n");
}

/** Convenience: stats computed once per answer for chips + callout + copy. */
export function statsFor(text: string, entities: EntityTerms[]): EntityMentionStats[] {
  return mentionStats(text || "", entities);
}
