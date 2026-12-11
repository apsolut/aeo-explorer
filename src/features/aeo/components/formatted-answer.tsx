import {
  type AnswerBlock,
  type InlineToken,
  looksLikeMarkdown,
  parseAnswerMarkdown,
} from "../lib/answer-markdown";
import { extractUrls } from "../lib/citation-urls";
import type { EntityTerms } from "../lib/mention-context";
import { AnswerText, renderAnswerRun } from "./answer-text";

/**
 * An engine answer rendered the way a human reads: headings, lists, bold,
 * code — with brand highlighting intact inside every run. Interpreting the
 * markdown is exactly what makes inline highlighting possible here (a
 * third-party markdown runtime owns its DOM; this one hands every text run
 * back through renderAnswerRun).
 *
 * Plain prose takes the verbatim AnswerText path untouched, so formatting can
 * never alter an answer that had no formatting to interpret.
 */

function InlineTokens({
  tokens,
  entities,
  keyPrefix,
  markerUrls,
}: {
  tokens: InlineToken[];
  entities: EntityTerms[];
  keyPrefix: string;
  markerUrls: string[];
}) {
  return (
    <>
      {tokens.map((t, i) => {
        const key = `${keyPrefix}-${i}`;
        switch (t.kind) {
          case "strong":
            return (
              <strong key={key} className="font-semibold text-foreground">
                {renderAnswerRun(t.text, entities, key, markerUrls)}
              </strong>
            );
          case "code":
            return (
              <code
                key={key}
                className="rounded-sm bg-muted px-1 py-0.5 font-mono text-[0.85em] text-foreground"
              >
                {t.text}
              </code>
            );
          case "link":
            return (
              <a
                key={key}
                href={t.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                title={t.url}
                className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
              >
                {renderAnswerRun(t.text, entities, key, markerUrls)}
              </a>
            );
          default:
            return <span key={key}>{renderAnswerRun(t.text, entities, key, markerUrls)}</span>;
        }
      })}
    </>
  );
}

function Block({
  block,
  entities,
  keyPrefix,
  markerUrls,
}: {
  block: AnswerBlock;
  entities: EntityTerms[];
  keyPrefix: string;
  markerUrls: string[];
}) {
  switch (block.type) {
    case "heading": {
      // Answers arrive with any heading depth; inside a card they are all
      // section labels, so depth maps to weight, not to page hierarchy.
      const cls =
        block.level <= 2
          ? "mt-3 mb-1 text-sm font-semibold text-foreground first:mt-0"
          : "mt-2.5 mb-1 text-[13px] font-semibold text-foreground first:mt-0";
      return (
        <p className={cls}>
          <InlineTokens
            tokens={block.tokens}
            entities={entities}
            keyPrefix={keyPrefix}
            markerUrls={markerUrls}
          />
        </p>
      );
    }
    case "list": {
      const ListTag = block.ordered ? "ol" : "ul";
      return (
        <ListTag
          className={`my-1.5 space-y-1 pl-5 ${block.ordered ? "list-decimal" : "list-disc"} marker:text-muted-foreground/60`}
        >
          {block.items.map((tokens, i) => (
            <li key={`${keyPrefix}-${i}`} className="leading-relaxed break-words">
              <InlineTokens
                tokens={tokens}
                entities={entities}
                keyPrefix={`${keyPrefix}-${i}`}
                markerUrls={markerUrls}
              />
            </li>
          ))}
        </ListTag>
      );
    }
    case "code":
      return (
        <pre className="my-2 overflow-x-auto rounded-md border bg-muted/60 p-2.5 font-mono text-xs leading-relaxed">
          {block.text}
        </pre>
      );
    default:
      return (
        <p className="my-1.5 leading-relaxed break-words whitespace-pre-wrap first:mt-0 last:mb-0">
          <InlineTokens
            tokens={block.tokens}
            entities={entities}
            keyPrefix={keyPrefix}
            markerUrls={markerUrls}
          />
        </p>
      );
  }
}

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
  const blocks = parseAnswerMarkdown(text);
  // Marker resolution needs the WHOLE answer's URL order — computed here,
  // once, and threaded into every text run regardless of block splits.
  const markerUrls = extractUrls(text).map((u) => u.url);
  return (
    <div className={className ?? "text-sm text-foreground/90"}>
      {blocks.map((b, i) => (
        <Block
          key={`b${i}`}
          block={b}
          entities={entities}
          keyPrefix={`b${i}`}
          markerUrls={markerUrls}
        />
      ))}
    </div>
  );
}
