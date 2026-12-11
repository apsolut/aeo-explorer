import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import { RunCompare, type CompareAnswer, type CompareRun } from "../components/run-compare";
import { diffUrls, diffWords } from "./answer-diff";

describe("diffWords", () => {
  it("collapses identical texts into one same segment", () => {
    expect(diffWords("hello world", "hello world")).toEqual([
      { text: "hello world", kind: "same" },
    ]);
    expect(diffWords("", "")).toEqual([{ text: "", kind: "same" }]);
  });

  it("treats whitespace-only differences as the same words", () => {
    expect(diffWords("hello   world", "hello world")).toEqual([
      { text: "hello world", kind: "same" },
    ]);
  });

  it("marks a pure insertion and merges adjacent added tokens", () => {
    expect(diffWords("hello world", "hello brave new world")).toEqual([
      { text: "hello", kind: "same" },
      { text: "brave new", kind: "added" },
      { text: "world", kind: "same" },
    ]);
  });

  it("marks a pure removal and merges adjacent removed tokens", () => {
    expect(diffWords("hello brave new world", "hello world")).toEqual([
      { text: "hello", kind: "same" },
      { text: "brave new", kind: "removed" },
      { text: "world", kind: "same" },
    ]);
  });

  it("marks a replacement as removed then added", () => {
    expect(diffWords("the cat sat", "the dog sat")).toEqual([
      { text: "the", kind: "same" },
      { text: "cat", kind: "removed" },
      { text: "dog", kind: "added" },
      { text: "sat", kind: "same" },
    ]);
  });

  it("falls back to a removed/added pair past 2500 tokens", () => {
    // Double spaces would be normalized by the LCS path. Keeping them proves
    // we returned the original strings instead of aligning token-by-token.
    const words = Array.from({ length: 2501 }, (_, i) => `t${i}`);
    const big = `${words.join("  ")} `;
    const other = "hello";

    expect(diffWords(big, other)).toEqual([
      { text: big, kind: "removed" },
      { text: other, kind: "added" },
    ]);
    expect(diffWords(other, big)).toEqual([
      { text: other, kind: "removed" },
      { text: big, kind: "added" },
    ]);
  });

  it("still aligns when both sides are exactly at the token cap", () => {
    const words = Array.from({ length: 2500 }, (_, i) => `t${i}`);
    const same = words.slice(0, 2499).join(" ");
    const a = words.join(" ");
    const b = `${same} changed`;

    expect(diffWords(a, b)).toEqual([
      { text: same, kind: "same" },
      { text: "t2499", kind: "removed" },
      { text: "changed", kind: "added" },
    ]);
  });
});

describe("diffUrls", () => {
  it("splits added, removed, and kept URLs, including markdown links", () => {
    const earlier = [
      "See [old docs](https://example.com/old) and https://keep.test/a.",
      "Also https://gone.example/path.",
    ].join(" ");
    const later = [
      "See [new docs](https://example.com/new) and https://keep.test/a",
      "Plus [extra](https://added.example/guide).",
    ].join(" ");

    expect(diffUrls(earlier, later)).toEqual({
      added: ["https://example.com/new", "https://added.example/guide"],
      removed: ["https://example.com/old", "https://gone.example/path"],
      kept: ["https://keep.test/a"],
    });
  });

  it("treats the same URL in markdown and bare form as kept", () => {
    expect(diffUrls("[x](https://keep.test/a)", "see https://keep.test/a")).toEqual({
      added: [],
      removed: [],
      kept: ["https://keep.test/a"],
    });
  });

  it("returns empty lists when neither side has a URL", () => {
    expect(diffUrls("no links here", "still none")).toEqual({
      added: [],
      removed: [],
      kept: [],
    });
  });
});

function answer(
  partial: Pick<CompareAnswer, "model" | "text" | "mention"> & Partial<CompareAnswer>,
): CompareAnswer {
  return {
    simulated: false,
    providerModel: null,
    providerRoute: null,
    latencyMs: null,
    completedAt: 1,
    ...partial,
  };
}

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

describe("RunCompare", () => {
  const runs: CompareRun[] = [
    { id: "later", completedAt: 1_700_000_000, avgVisibility: 80 },
    { id: "earlier", completedAt: 1_600_000_000, avgVisibility: 20 },
  ];
  const earlier = "the cat sat https://old.example/a";
  const later = "the dog sat https://new.example/b";
  const runAnswers: Record<string, CompareAnswer[]> = {
    earlier: [answer({ model: "gpt", text: earlier, mention: false })],
    later: [answer({ model: "gpt", text: later, mention: true })],
  };

  function view() {
    return createElement(RunCompare, { runs, runAnswers });
  }

  it("keeps both answers plain until Highlight changes is turned on", async () => {
    const { host, unmount } = await mount(view());
    expect(host.querySelector("[data-testid='compare-run-a']")).toBeTruthy();
    expect(host.querySelector("[data-testid='compare-run-b']")).toBeTruthy();
    const toggle = host.querySelector("input[type='checkbox']");
    expect(toggle).toBeInstanceOf(HTMLInputElement);
    expect((toggle as HTMLInputElement).checked).toBe(false);
    expect(host.querySelector("ins, del")).toBeNull();
    expect(host.textContent).toContain(`“${earlier}”`);
    expect(host.textContent).toContain(`“${later}”`);
    expect(
      [...host.querySelectorAll("[data-slot='badge']")].some(
        (badge) => badge.textContent === "changed",
      ),
    ).toBe(true);
    await unmount();
  });

  it("shows a merged word diff in column B and source host chips", async () => {
    const { host, unmount } = await mount(view());
    const links = [...host.querySelectorAll("a")].map((anchor) => ({
      href: anchor.getAttribute("href"),
      text: anchor.textContent,
      target: anchor.getAttribute("target"),
      rel: anchor.getAttribute("rel"),
    }));
    expect(links).toEqual([
      {
        href: "https://new.example/b",
        text: "+ new.example",
        target: "_blank",
        rel: "noopener noreferrer nofollow",
      },
      {
        href: "https://old.example/a",
        text: "− old.example",
        target: "_blank",
        rel: "noopener noreferrer nofollow",
      },
    ]);

    const toggle = host.querySelector("input[type='checkbox']") as HTMLInputElement;
    await act(async () => {
      toggle.click();
    });

    const row = host.querySelectorAll(".divide-y > div")[1] as HTMLElement;
    const columnA = row.children[1] as HTMLElement;
    const columnB = row.children[2] as HTMLElement;
    expect(columnA.querySelector("ins, del")).toBeNull();
    expect(columnA.textContent).toContain(`“${earlier}”`);
    expect(columnB.querySelector("del")?.textContent).toBe("cat");
    expect(columnB.querySelector("ins")?.textContent).toBe("dog");
    expect(columnB.textContent).toContain("“the cat dog sat");
    await unmount();
  });

  it("omits the sources line when the URL sets match", async () => {
    const same = "see https://keep.test/a for both";
    const { host, unmount } = await mount(
      createElement(RunCompare, {
        runs,
        runAnswers: {
          earlier: [answer({ model: "gpt", text: same, mention: true })],
          later: [answer({ model: "gpt", text: same, mention: true })],
        },
      }),
    );
    expect(host.querySelector("a")).toBeNull();
    expect(host.textContent).not.toContain("Sources");
    expect(
      [...host.querySelectorAll("[data-slot='badge']")].some(
        (badge) => badge.textContent === "changed",
      ),
    ).toBe(false);
    await unmount();
  });
});
