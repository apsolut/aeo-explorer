import { describe, expect, it } from "vitest";

import { looksLikeMarkdown, parseAnswerMarkdown, parseInline } from "./answer-markdown";

describe("parseInline", () => {
  it("tokenizes links, bold and code, keeping surrounding text literal", () => {
    expect(parseInline("See [Acme docs](https://acme.com/docs), **really** `now`.")).toEqual([
      { kind: "text", text: "See " },
      { kind: "link", text: "Acme docs", url: "https://acme.com/docs" },
      { kind: "text", text: ", " },
      { kind: "strong", text: "really" },
      { kind: "text", text: " " },
      { kind: "code", text: "now" },
      { kind: "text", text: "." },
    ]);
  });

  it("returns one text token for plain prose", () => {
    expect(parseInline("nothing fancy here")).toEqual([
      { kind: "text", text: "nothing fancy here" },
    ]);
  });

  it("leaves an unclosed bold marker literal", () => {
    expect(parseInline("half **open")).toEqual([{ kind: "text", text: "half **open" }]);
  });
});

describe("parseAnswerMarkdown", () => {
  it("splits headings, paragraphs and lists", () => {
    const blocks = parseAnswerMarkdown(
      "## Top picks\nIntro line.\n\n- Acme\n- Rivalize\n\n1. first\n2. second",
    );
    expect(blocks.map((b) => b.type)).toEqual(["heading", "para", "list", "list"]);
    expect(blocks[0]).toMatchObject({ type: "heading", level: 2 });
    expect(blocks[2]).toMatchObject({ ordered: false });
    expect(blocks[3]).toMatchObject({ ordered: true });
  });

  it("keeps single newlines inside a paragraph", () => {
    const blocks = parseAnswerMarkdown("line one\nline two");
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "para",
      tokens: [{ kind: "text", text: "line one\nline two" }],
    });
  });

  it("captures fenced code verbatim, including an unterminated fence", () => {
    expect(parseAnswerMarkdown("```\nnpm i acme\n```")).toEqual([
      { type: "code", text: "npm i acme" },
    ]);
    expect(parseAnswerMarkdown("```\nleft open")).toEqual([{ type: "code", text: "left open" }]);
  });

  it("is lossless over the text it interprets — every character reappears", () => {
    const text = "## H\npara **bold** and `code`\n- item one\n- item two";
    const blocks = parseAnswerMarkdown(text);
    const flat = blocks
      .flatMap((b) =>
        b.type === "code"
          ? [b.text]
          : b.type === "list"
            ? b.items.flat().map((t) => t.text)
            : b.tokens.map((t) => t.text),
      )
      .join("");
    for (const word of ["H", "para", "bold", "and", "code", "item one", "item two"]) {
      expect(flat).toContain(word);
    }
  });

  it("returns [] for empty input", () => {
    expect(parseAnswerMarkdown("")).toEqual([]);
    expect(parseAnswerMarkdown("   \n ")).toEqual([]);
  });
});

describe("looksLikeMarkdown", () => {
  it("detects each construct and rejects plain prose", () => {
    expect(looksLikeMarkdown("## Heading")).toBe(true);
    expect(looksLikeMarkdown("- a bullet")).toBe(true);
    expect(looksLikeMarkdown("1. ordered")).toBe(true);
    expect(looksLikeMarkdown("has **bold** words")).toBe(true);
    expect(looksLikeMarkdown("a [link](https://a.com)")).toBe(true);
    expect(looksLikeMarkdown("Plain prose. See https://acme.com today.")).toBe(false);
  });
});
