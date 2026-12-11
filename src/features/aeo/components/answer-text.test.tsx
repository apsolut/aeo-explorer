import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { describe, expect, it } from "vitest";

import type { EntityTerms } from "../lib/mention-context";
import {
  AnswerSources,
  AnswerText,
  answerToMarkdown,
  MentionChips,
  MentionedInstead,
  statsFor,
} from "./answer-text";

const comps = [
  { entityId: "acme", name: "Acme" },
  { entityId: "rival", name: "Rivalize" },
];
const entities: EntityTerms[] = [
  { entityId: "acme", terms: ["Acme"], isOwned: true },
  { entityId: "rival", terms: ["Rivalize"] },
];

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

describe("AnswerText", () => {
  it("wraps tracked brands in <mark> and leaves the text otherwise intact", async () => {
    const text = "Acme leads, Rivalize follows.";
    const { host, unmount } = await mount(<AnswerText text={text} entities={entities} />);
    expect(host.textContent).toBe(text);
    const marks = [...host.querySelectorAll("mark")].map((m) => m.textContent);
    expect(marks).toEqual(["Acme", "Rivalize"]);
    await unmount();
  });

  it("never emits raw HTML from the answer — tags render as literal text", async () => {
    const hostile = 'Acme <img src=x onerror="alert(1)"> done';
    const { host, unmount } = await mount(<AnswerText text={hostile} entities={entities} />);
    expect(host.querySelector("img")).toBeNull();
    expect(host.textContent).toContain("<img src=x");
    await unmount();
  });

  it("linkifies URLs in the answer", async () => {
    const { host, unmount } = await mount(
      <AnswerText text="See https://acme.com/docs for more." entities={entities} />,
    );
    const link = host.querySelector("a");
    expect(link?.getAttribute("href")).toBe("https://acme.com/docs");
    expect(link?.getAttribute("rel")).toContain("noopener");
    await unmount();
  });

  it("does not highlight a brand inside its own URL — the link stays whole", async () => {
    const { host, unmount } = await mount(
      <AnswerText text="Docs at https://acme.com/guide today." entities={entities} />,
    );
    const link = host.querySelector("a");
    expect(link?.textContent).toBe("https://acme.com/guide");
    expect(host.querySelectorAll("mark")).toHaveLength(0);
    await unmount();
  });

  it("still highlights a brand named outside the URL in the same sentence", async () => {
    const { host, unmount } = await mount(
      <AnswerText text="Acme docs: https://acme.com/guide" entities={entities} />,
    );
    expect([...host.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["Acme"]);
    expect(host.querySelector("a")?.textContent).toBe("https://acme.com/guide");
    await unmount();
  });

  it("links [n] markers to the nth URL when the answer carries its source list", async () => {
    const text = "Acme leads.[2] Sources: https://one.com/a https://two.com/b";
    const { host, unmount } = await mount(<AnswerText text={text} entities={entities} />);
    const links = [...host.querySelectorAll("a")];
    const marker = links.find((a) => a.textContent === "[2]");
    expect(marker?.getAttribute("href")).toBe("https://two.com/b");
    await unmount();
  });

  it("renders unresolvable [n] markers as muted superscript with an honest tooltip", async () => {
    const { host, unmount } = await mount(
      <AnswerText text="Acme leads the field.[4]" entities={entities} />,
    );
    const sup = host.querySelector("sup");
    expect(sup?.textContent).toBe("[4]");
    expect(sup?.getAttribute("title")).toContain("did not include its link");
    expect(host.querySelector("a")).toBeNull();
    await unmount();
  });

  it("renders a span, not a p, in inline mode", async () => {
    const { host, unmount } = await mount(
      <AnswerText text="Acme." entities={entities} inline className="x" />,
    );
    expect(host.querySelector("p")).toBeNull();
    expect(host.querySelector("span")).not.toBeNull();
    await unmount();
  });
});

describe("MentionChips", () => {
  it("puts the owned brand first and shows rank plus repeat count", async () => {
    const text = "Rivalize is popular. Acme is solid. Acme again.";
    const { host, unmount } = await mount(
      <MentionChips stats={statsFor(text, entities)} comps={comps} />,
    );
    const chips = host.textContent ?? "";
    expect(chips.indexOf("Acme")).toBeLessThan(chips.indexOf("Rivalize"));
    expect(chips).toContain("#2"); // Acme is named second in the text
    expect(chips).toContain("×2");
    await unmount();
  });

  it("renders nothing when no brand was found", async () => {
    const { host, unmount } = await mount(<MentionChips stats={[]} comps={comps} />);
    expect(host.textContent).toBe("");
    await unmount();
  });
});

describe("MentionedInstead", () => {
  it("names the rivals that appeared, in order", async () => {
    const stats = statsFor("Rivalize is the pick.", entities);
    const { host, unmount } = await mount(<MentionedInstead stats={stats} comps={comps} />);
    expect(host.textContent).toContain("Mentioned instead:");
    expect(host.textContent).toContain("Rivalize");
    await unmount();
  });

  it("stays silent when only the owned brand appeared", async () => {
    const stats = statsFor("Acme is the pick.", entities);
    const { host, unmount } = await mount(<MentionedInstead stats={stats} comps={comps} />);
    expect(host.textContent).toBe("");
    await unmount();
  });
});

describe("AnswerSources", () => {
  it("lists unique hosts as outbound links", async () => {
    const { host, unmount } = await mount(
      <AnswerSources text="See https://g2.com/x and https://www.reddit.com/y" />,
    );
    const hosts = [...host.querySelectorAll("a")].map((a) => a.textContent);
    expect(hosts).toEqual(["g2.com", "reddit.com"]);
    await unmount();
  });

  it("renders nothing when the answer carries no URLs", async () => {
    const { host, unmount } = await mount(<AnswerSources text="No links here." />);
    expect(host.textContent).toBe("");
    await unmount();
  });
});

describe("answerToMarkdown", () => {
  it("carries the engine, verdict, brands, text and sources", () => {
    const text = "Acme wins. See https://acme.com/docs";
    const md = answerToMarkdown({
      model: "gpt-5.5",
      text,
      mention: true,
      stats: statsFor(text, entities),
      comps,
    });
    expect(md).toContain("## gpt-5.5");
    expect(md).toContain("**Mentioned**");
    expect(md).toContain("Acme #1");
    expect(md).toContain(text);
    expect(md).toContain("- https://acme.com/docs");
  });

  it("states a miss plainly and omits the sources block when there are none", () => {
    const md = answerToMarkdown({ model: "gemini", text: "Nobody named.", mention: false });
    expect(md).toContain("**Not mentioned**");
    expect(md).not.toContain("Sources cited");
  });
});
