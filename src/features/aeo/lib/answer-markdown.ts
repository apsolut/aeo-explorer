/**
 * Minimal markdown parsing for engine answers.
 *
 * Engines answer in markdown — headings, bullet lists, **bold**, `code`,
 * [links](…) — and rendering that as a flat wall of text makes the reader do
 * the formatting in their head. This parses just the constructs engines
 * actually emit, and nothing more: no HTML, no images, no tables, no nesting.
 * Anything unrecognised stays verbatim text, so a parse can never lose or
 * invent characters — only interpret the markers it understands.
 *
 * Pure and client-safe: no db, no React (the components render the tokens).
 */

export type InlineToken =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; url: string };

export type AnswerBlock =
  | { type: "heading"; level: number; tokens: InlineToken[] }
  | { type: "para"; tokens: InlineToken[] }
  | { type: "list"; ordered: boolean; items: InlineToken[][] }
  | { type: "code"; text: string };

const HEADING = /^(#{1,4})\s+(.*)$/;
const BULLET = /^\s{0,3}[-*•]\s+(.*)$/;
const ORDERED = /^\s{0,3}(\d{1,3})[.)]\s+(.*)$/;
const FENCE = /^\s{0,3}```/;

/** [label](url) · **bold** · `code` — first match wins, left to right. */
const INLINE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|`([^`\n]+)`/g;

/** One text run into inline tokens; unmatched stretches stay literal text. */
export function parseInline(text: string): InlineToken[] {
  const out: InlineToken[] = [];
  let cursor = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > cursor) out.push({ kind: "text", text: text.slice(cursor, at) });
    if (m[1] !== undefined && m[2] !== undefined) {
      out.push({ kind: "link", text: m[1], url: m[2] });
    } else if (m[3] !== undefined) {
      out.push({ kind: "strong", text: m[3] });
    } else if (m[4] !== undefined) {
      out.push({ kind: "code", text: m[4] });
    }
    cursor = at + m[0].length;
  }
  if (cursor < text.length) out.push({ kind: "text", text: text.slice(cursor) });
  return out;
}

/**
 * The answer split into renderable blocks. Consecutive list lines fold into
 * one list; blank lines close a paragraph; a paragraph keeps its internal
 * single newlines (they are the engine's line breaks, not ours to collapse).
 */
export function parseAnswerMarkdown(text: string): AnswerBlock[] {
  const src = String(text ?? "");
  if (!src.trim()) return [];

  const blocks: AnswerBlock[] = [];
  const lines = src.split(/\r?\n/);
  let para: string[] = [];
  let list: { ordered: boolean; items: InlineToken[][] } | null = null;
  let fence: string[] | null = null;

  const flushPara = () => {
    if (para.length > 0) {
      blocks.push({ type: "para", tokens: parseInline(para.join("\n")) });
      para = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push({ type: "list", ordered: list.ordered, items: list.items });
      list = null;
    }
  };

  for (const line of lines) {
    if (fence) {
      if (FENCE.test(line)) {
        blocks.push({ type: "code", text: fence.join("\n") });
        fence = null;
      } else {
        fence.push(line);
      }
      continue;
    }
    if (FENCE.test(line)) {
      flushPara();
      flushList();
      fence = [];
      continue;
    }

    const heading = line.match(HEADING);
    if (heading?.[1] && heading[2] !== undefined) {
      flushPara();
      flushList();
      blocks.push({ type: "heading", level: heading[1].length, tokens: parseInline(heading[2]) });
      continue;
    }

    const bullet = line.match(BULLET);
    const ordered = bullet ? null : line.match(ORDERED);
    if (bullet?.[1] !== undefined || ordered?.[2] !== undefined) {
      flushPara();
      const isOrdered = !!ordered;
      if (!list || list.ordered !== isOrdered) {
        flushList();
        list = { ordered: isOrdered, items: [] };
      }
      list.items.push(parseInline((bullet?.[1] ?? ordered?.[2]) as string));
      continue;
    }

    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }

    flushList();
    para.push(line);
  }

  // An unterminated fence is a formatting accident — keep its text as code.
  if (fence !== null && (fence as string[]).length > 0) {
    blocks.push({ type: "code", text: (fence as string[]).join("\n") });
  }
  flushPara();
  flushList();
  return blocks;
}

/** True when interpreting would change anything — plain prose stays plain. */
export function looksLikeMarkdown(text: string): boolean {
  const src = String(text ?? "");
  return (
    /^#{1,4}\s/m.test(src) ||
    /^\s{0,3}[-*•]\s/m.test(src) ||
    /^\s{0,3}\d{1,3}[.)]\s/m.test(src) ||
    /\*\*[^*\n]+\*\*/.test(src) ||
    /\[[^\]]+\]\(https?:\/\//.test(src) ||
    /^\s{0,3}```/m.test(src)
  );
}
