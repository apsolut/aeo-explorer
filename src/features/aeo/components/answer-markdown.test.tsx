import { act } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import { looksLikeMarkdown, stripMarkdownForPreview } from "../lib/answer-markdown";
import type { EntityTerms } from "../lib/mention-context";
import { FormattedAnswer as AnswerMarkdown, safeAnswerUrl } from "./answer-markdown";

const entities: EntityTerms[] = [
  { entityId: "claude", terms: ["Claude Code"], isOwned: true },
  { entityId: "aider", terms: ["Aider"] },
];

// Alek's reported answer, verbatim structure.
const ALEK_ANSWER = [
  "That said, the “best” depends on your workflow:",
  "",
  "| Tool | Best for | Why |",
  "|---|---|---|",
  "| Claude Code | Best terminal-first coding agent | Strong repo understanding, good at multi-file edits, natural CLI workflow |",
  "| Aider | Best open/source-friendly CLI option | Git-aware, model-agnostic, excellent for patch-style edits from the terminal |",
  "| GitHub Copilot CLI / Copilot in shell | Quick command help | Good for shell commands, less of a full coding agent |",
  "",
  "My recommendation:",
  "",
  "- Use Claude Code if you want the most capable “AI coworker in the terminal.”",
  "- Use Aider if you want something more transparent, scriptable, git-focused, and model-flexible.",
  "- Use Copilot CLI if you mostly need help with shell commands rather than whole-codebase changes.",
].join("\n");

async function mount(node: ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(node);
  });
  return {
    host,
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

describe("AnswerMarkdown — GFM", () => {
  it("renders Alek's table as a real, scrollable table and the bullets as a list", async () => {
    const { host, unmount } = await mount(
      <AnswerMarkdown text={ALEK_ANSWER} entities={entities} />,
    );
    const table = host.querySelector("table");
    expect(table).not.toBeNull();
    expect([...host.querySelectorAll("th")].map((t) => t.textContent)).toEqual([
      "Tool",
      "Best for",
      "Why",
    ]);
    expect(host.querySelectorAll("tbody tr")).toHaveLength(3);
    expect(host.querySelectorAll("td")).toHaveLength(9);
    expect(table?.parentElement?.className).toContain("overflow-x-auto");
    expect(host.querySelectorAll("ul li")).toHaveLength(3);
    expect(host.textContent).not.toContain("|");
    expect(host.textContent).not.toContain("---");
    await unmount();
  });

  it("detects a table-only answer as markdown", () => {
    expect(looksLikeMarkdown("| A | B |\n|---|---|\n| 1 | 2 |")).toBe(true);
    expect(looksLikeMarkdown("Plain prose with a | pipe in it.")).toBe(false);
  });

  it("highlights owned brand and competitor names inside table cells and lists", async () => {
    const { host, unmount } = await mount(
      <AnswerMarkdown text={ALEK_ANSWER} entities={entities} />,
    );
    const cellMarks = [...host.querySelectorAll("td mark")];
    expect(cellMarks.map((m) => m.textContent)).toEqual(["Claude Code", "Aider"]);
    expect(cellMarks[0]?.className).toContain("bg-primary/15");
    expect(cellMarks[1]?.className).toContain("bg-amber-500/15");
    expect([...host.querySelectorAll("li mark")].map((m) => m.textContent)).toEqual([
      "Claude Code",
      "Aider",
    ]);
    await unmount();
  });

  it("renders headings, bold, italic, inline code and blockquotes", async () => {
    const text = "# Title\n\nSome **bold** and *soft* text with `npm i`.\n\n> quoted";
    const { host, unmount } = await mount(<AnswerMarkdown text={text} entities={[]} />);
    expect(host.textContent).toContain("Title");
    expect(host.textContent).not.toContain("#");
    expect(host.querySelector("strong")?.textContent).toBe("bold");
    expect(host.querySelector("em")?.textContent).toBe("soft");
    expect(host.querySelector("code")?.textContent).toBe("npm i");
    expect(host.querySelector("blockquote")?.textContent).toContain("quoted");
    await unmount();
  });

  it("keeps single line breaks inside a paragraph", async () => {
    const { host, unmount } = await mount(
      <AnswerMarkdown text={"- item\n\nline one\nline two"} entities={[]} />,
    );
    expect(host.querySelectorAll("br")).toHaveLength(1);
    await unmount();
  });

  it("opens links safely in a new tab and highlights brands in the label", async () => {
    const { host, unmount } = await mount(
      <AnswerMarkdown
        text="See [Aider docs](https://aider.chat) or https://claude.com/code"
        entities={entities}
      />,
    );
    const links = [...host.querySelectorAll("a")];
    expect(links.length).toBeGreaterThanOrEqual(2);
    for (const a of links) {
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toContain("noopener");
    }
    expect(links[0]?.textContent).toBe("Aider docs");
    expect(links[0]?.querySelector("mark")?.textContent).toBe("Aider");
    expect(host.querySelector("a a")).toBeNull();
    await unmount();
  });

  it("never renders raw HTML from an answer", async () => {
    const hostile =
      '- **x** <script>alert(1)</script> <img src=x onerror="alert(1)">\n\n| a |\n|---|\n| <b>y</b> |';
    const { host, unmount } = await mount(<AnswerMarkdown text={hostile} entities={[]} />);
    expect(host.querySelector("script")).toBeNull();
    expect(host.querySelector("img")).toBeNull();
    expect(host.querySelector("b")).toBeNull();
    expect(host.textContent).toContain("<script>alert(1)</script>");
    await unmount();
  });

  it("drops javascript: and data: link targets", async () => {
    const { host, unmount } = await mount(
      <AnswerMarkdown
        text={
          "- [click](javascript:alert(1))\n- [d](data:text/html,hi)\n- [ok](https://ok.example)"
        }
        entities={[]}
      />,
    );
    const hrefs = [...host.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.some((h) => /^(javascript|data):/i.test(h))).toBe(false);
    expect(hrefs).toContain("https://ok.example");
    expect(host.textContent).toContain("click");
    await unmount();
  });

  it("allows only http(s) and mailto URLs", () => {
    expect(safeAnswerUrl("https://a.example")).toBe("https://a.example");
    expect(safeAnswerUrl("mailto:x@example.com")).toBe("mailto:x@example.com");
    expect(safeAnswerUrl("javascript:alert(1)")).toBe("");
    expect(safeAnswerUrl("data:text/html,x")).toBe("");
    expect(safeAnswerUrl("/relative")).toBe("");
  });
});

describe("stripMarkdownForPreview", () => {
  it("turns Alek's table and list answer into clean plain text", () => {
    const out = stripMarkdownForPreview(ALEK_ANSWER);
    expect(out).not.toMatch(/\||---|\n/);
    expect(out).toContain("Tool · Best for · Why");
    expect(out).toContain("Claude Code · Best terminal-first coding agent");
    expect(out).toContain("Use Aider if you want");
    expect(out.startsWith("That said")).toBe(true);
  });

  it("removes headings, emphasis, code, quotes and link syntax", () => {
    expect(
      stripMarkdownForPreview(
        "## Top picks\n> **Acme** is `fast`\n1. See [Acme docs](https://acme.com)\n---\n~~old~~",
      ),
    ).toBe("Top picks Acme is fast See Acme docs old");
  });

  it("leaves plain prose and snake_case untouched", () => {
    expect(stripMarkdownForPreview("Acme is solid, use snake_case names.")).toBe(
      "Acme is solid, use snake_case names.",
    );
    expect(stripMarkdownForPreview("")).toBe("");
  });
});
