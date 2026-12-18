import { Children, cloneElement, Fragment, isValidElement, type ReactNode } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";

import { looksLikeMarkdown } from "../lib/answer-markdown";
import { extractUrls } from "../lib/citation-urls";
import type { EntityTerms } from "../lib/mention-context";
import { AnswerText, renderAnswerRun } from "./answer-text";

/**
 * An engine answer rendered the way a human reads it: GFM tables, headings,
 * lists, bold/italic, quotes, code and links — with brand / competitor
 * highlighting intact inside every text run.
 *
 * react-markdown parses CommonMark + GFM into React elements and never renders
 * raw HTML (no rehype-raw), so answer HTML stays literal text. Every text node
 * it produces is passed back through renderAnswerRun, the same highlighter the
 * plain view uses, so the two can never disagree about what counts as a mention.
 *
 * Plain prose takes the verbatim AnswerText path untouched, so formatting can
 * never alter an answer that had no formatting to interpret.
 */

/** Only http(s) and mailto links survive; everything else loses its href. */
export function safeAnswerUrl(url: string): string {
  const value = defaultUrlTransform(url);
  if (!value) return "";
  if (/^(https?:|mailto:)/i.test(value)) return value;
  // Relative / anchor links inside an answer have nowhere sensible to go.
  return "";
}

type HighlightCtx = {
  entities: EntityTerms[];
  markerUrls: string[];
  /** Inside an <a>: highlight mentions but never nest another link. */
  inLink: boolean;
  key: string;
};

/** Walk react-markdown output and highlight text nodes; code stays verbatim. */
function highlight(node: ReactNode, ctx: HighlightCtx): ReactNode {
  return Children.map(node, (child, i) => {
    const key = `${ctx.key}-${i}`;
    if (typeof child === "string") {
      if (!ctx.inLink) return renderAnswerRun(child, ctx.entities, key, ctx.markerUrls);
      // Inside a link: marks only. Render the run, then unwrap any anchors it made.
      return unwrapAnchors(renderAnswerRun(child, ctx.entities, key, ctx.markerUrls));
    }
    if (typeof child === "number") return child;
    if (!isValidElement<{ children?: ReactNode }>(child)) return child;
    if (child.type === CodeBlock || child.type === PreBlock) return child;
    if (child.props.children == null) return child;
    const inLink = ctx.inLink || child.type === "a" || child.type === LinkAnchor;
    return cloneElement(child, undefined, highlight(child.props.children, { ...ctx, inLink, key }));
  });
}

function unwrapAnchors(nodes: ReactNode[]): ReactNode[] {
  return nodes.map((n, i) =>
    isValidElement<{ children?: ReactNode }>(n) && (n.type === "a" || n.type === LinkAnchor) ? (
      <Fragment key={`u${i}`}>{n.props.children}</Fragment>
    ) : (
      n
    ),
  );
}

/**
 * Single newlines inside a paragraph are the engine's line breaks. CommonMark
 * folds them into spaces, so turn them into hard breaks (two trailing spaces)
 * outside fenced / indented code, where whitespace is content.
 */
export function preserveLineBreaks(src: string): string {
  const lines = src.split("\n");
  let fence: string | null = null;
  return lines
    .map((line, i) => {
      const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})/);
      if (fence) {
        if (
          fenceMatch?.[1] &&
          fenceMatch[1][0] === fence[0] &&
          fenceMatch[1].length >= fence.length
        ) {
          fence = null;
        }
        return line;
      }
      if (fenceMatch?.[1]) {
        fence = fenceMatch[1];
        return line;
      }
      const next = lines[i + 1];
      if (
        next !== undefined &&
        line.trim() !== "" &&
        next.trim() !== "" &&
        !/^( {4}|\t)/.test(line) &&
        !/\s{2}$/.test(line) &&
        !/\\\\$/.test(line)
      ) {
        return `${line}  `;
      }
      return line;
    })
    .join("\n");
}

function CodeBlock({
  children,
  className: codeClass,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <code
      className={`rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.85em] text-foreground ${
        codeClass ?? ""
      }`}
    >
      {children}
    </code>
  );
}

function PreBlock({ children }: { children?: ReactNode }) {
  // Markdown fences end with a newline; drop it so the block doesn't end on a blank line.
  const content = Children.map(children, (c) =>
    isValidElement<{ children?: ReactNode }>(c) && typeof c.props.children === "string"
      ? cloneElement(c, undefined, c.props.children.replace(/\n$/, ""))
      : c,
  );
  return (
    <pre className="my-2 max-w-full overflow-x-auto rounded-md border border-border bg-muted/60 p-2.5 font-mono text-xs leading-relaxed text-foreground [&_code]:bg-transparent [&_code]:p-0">
      {content}
    </pre>
  );
}

function LinkAnchor({
  children,
  href,
  title,
}: {
  children?: ReactNode;
  href?: string;
  title?: string;
}) {
  // Unsafe schemes (javascript:, data:, …) lose their href and render as text.
  if (!href) return <span>{children}</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      title={title ?? href}
      className={`break-words ${LINK_CLASS}`}
    >
      {children}
    </a>
  );
}

const LINK_CLASS =
  "text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary";

export function FormattedAnswer({
  text,
  entities,
  className,
}: {
  text: string;
  entities: EntityTerms[];
  className?: string;
}) {
  if (!looksLikeMarkdown(text)) {
    return (
      <AnswerText
        text={text}
        entities={entities}
        className={
          className ?? "leading-relaxed break-words whitespace-pre-wrap text-foreground/90"
        }
      />
    );
  }
  if (!text) return <p className={className}>(empty answer)</p>;

  // Marker resolution needs the WHOLE answer's URL order.
  const markerUrls = extractUrls(text).map((u) => u.url);
  const h = (children: ReactNode, key: string) =>
    highlight(children, { entities, markerUrls, inLink: false, key });

  const headingClass = (level: number) =>
    level <= 2
      ? "mt-3 mb-1 text-sm font-semibold text-foreground first:mt-0"
      : "mt-2.5 mb-1 text-[13px] font-semibold text-foreground first:mt-0";

  return (
    <div className={`answer-markdown min-w-0 ${className ?? "text-sm text-foreground/90"}`}>
      <Markdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeAnswerUrl}
        components={{
          p: ({ children }) => (
            <p className="my-1.5 leading-relaxed break-words first:mt-0 last:mb-0">
              {h(children, "p")}
            </p>
          ),
          h1: ({ children }) => <p className={headingClass(1)}>{h(children, "h1")}</p>,
          h2: ({ children }) => <p className={headingClass(2)}>{h(children, "h2")}</p>,
          h3: ({ children }) => <p className={headingClass(3)}>{h(children, "h3")}</p>,
          h4: ({ children }) => <p className={headingClass(4)}>{h(children, "h4")}</p>,
          h5: ({ children }) => <p className={headingClass(5)}>{h(children, "h5")}</p>,
          h6: ({ children }) => <p className={headingClass(6)}>{h(children, "h6")}</p>,
          ul: ({ children }) => (
            <ul className="my-1.5 list-disc space-y-1 pl-5 marker:text-muted-foreground/60 [&_ol]:my-1 [&_ul]:my-1">
              {children}
            </ul>
          ),
          ol: ({ children, start }) => (
            <ol
              start={start}
              className="my-1.5 list-decimal space-y-1 pl-5 marker:text-muted-foreground/60 [&_ol]:my-1 [&_ul]:my-1"
            >
              {children}
            </ol>
          ),
          li: ({ children, className: liClass }) => (
            <li
              className={`leading-relaxed break-words ${
                liClass?.includes("task-list-item") ? "-ml-5 list-none" : ""
              }`}
            >
              {h(children, "li")}
            </li>
          ),
          input: ({ checked }) => (
            <input
              type="checkbox"
              checked={!!checked}
              disabled
              readOnly
              className="mr-1.5 align-middle accent-primary"
            />
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-foreground">{children}</strong>
          ),
          em: ({ children }) => <em className="italic">{children}</em>,
          del: ({ children }) => (
            <del className="text-muted-foreground line-through">{children}</del>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-2 border-l-2 border-border pl-3 text-muted-foreground italic">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-3 border-border" />,
          a: LinkAnchor,
          img: ({ alt }) => (alt ? <span className="text-muted-foreground">{alt}</span> : null),
          pre: PreBlock,
          code: CodeBlock,
          table: ({ children }) => (
            <div
              className="my-2 max-w-full overflow-x-auto rounded-md border border-border"
              tabIndex={0}
              role="region"
              aria-label="Answer table"
            >
              <table className="w-full border-collapse text-left text-[13px] leading-relaxed">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => <thead className="bg-muted/60">{children}</thead>,
          tbody: ({ children }) => (
            <tbody className="[&_tr:last-child_td]:border-b-0">{children}</tbody>
          ),
          tr: ({ children }) => (
            <tr className="border-b border-border last:border-b-0">{children}</tr>
          ),
          th: ({ children, style }) => (
            <th
              style={style}
              className="border-b border-border px-3 py-2 align-top font-semibold text-foreground"
            >
              {h(children, "th")}
            </th>
          ),
          td: ({ children, style }) => (
            <td style={style} className="px-3 py-2 align-top break-words text-foreground/90">
              {h(children, "td")}
            </td>
          ),
        }}
      >
        {preserveLineBreaks(String(text))}
      </Markdown>
    </div>
  );
}
