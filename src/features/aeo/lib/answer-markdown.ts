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
    /^\s{0,3}```/m.test(src) ||
    /^\s{0,3}~~~/m.test(src) ||
    // GFM tables: a header row followed by a |---|:--:| delimiter row.
    /^\s{0,3}\|?.*\|.*\n\s{0,3}\|?\s*:?-{1,}:?\s*\|/m.test(src) ||
    /^\s{0,3}>\s?\S/m.test(src) ||
    /^\s{0,3}([-*_])(\s*\1){2,}\s*$/m.test(src) ||
    /~~[^~\n]+~~/.test(src)
  );
}

/**
 * Markdown → readable plain text for compact previews and peeks, where the
 * formatting can't be shown and raw markers (`|---|`, `##`, `**`, `[a](b)`)
 * are pure noise. Lossy on purpose; full views render the real markdown.
 */
export function stripMarkdownForPreview(text: string): string {
  let s = String(text ?? "");
  if (!s) return "";
  s = s.replace(/\r\n?/g, "\n");
  // Fenced code: drop the fence lines, keep the code.
  s = s.replace(/^\s{0,3}(?:`{3,}|~{3,})[^\n]*$/gm, "");
  // Images → alt text; links → label.
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  s = s.replace(/<((?:https?|mailto):[^>\s]+)>/g, "$1");
  const out: string[] = [];
  for (const raw of s.split("\n")) {
    let line = raw;
    // Table delimiter rows (|---|:--:|) carry no content.
    if (line.includes("-") && /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(line)) {
      continue;
    }
    // Horizontal rules.
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) continue;
    // Table rows: cells joined with a middle dot.
    const trimmed = line.trim();
    if (
      (trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length > 1) ||
      /^[^|\n]+\|[^|\n]+\|/.test(trimmed)
    ) {
      const cells = trimmed
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split(/(?<!\\)\|/)
        .map((c) => c.trim())
        .filter((c) => c.length > 0);
      line = cells.join(" · ");
    }
    line = line.replace(/^\s{0,3}#{1,6}\s+/, "").replace(/\s+#+\s*$/, "");
    line = line.replace(/^(\s*>\s?)+/, "");
    line = line.replace(/^\s*[-*+•]\s+(\[([ xX])\]\s+)?/, "");
    line = line.replace(/^\s*\d{1,3}[.)]\s+/, "");
    out.push(line.trim());
  }
  s = out.join("\n");
  // Emphasis / inline code markers.
  s = s.replace(/\*\*\*([^*\n]+)\*\*\*/g, "$1");
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "$1");
  s = s.replace(/__([^_\n]+)__/g, "$1");
  s = s.replace(/~~([^~\n]+)~~/g, "$1");
  s = s.replace(/(^|[^\w*])\*([^*\s][^*\n]*?)\*(?![\w*])/g, "$1$2");
  s = s.replace(/(^|[^\w_])_([^_\s][^_\n]*?)_(?![\w_])/g, "$1$2");
  s = s.replace(/`+([^`\n]*)`+/g, "$1");
  return s
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l) => l.length > 0)
    .join(" ")
    .trim();
}
