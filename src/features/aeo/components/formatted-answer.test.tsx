import { act } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import type { EntityTerms } from "../lib/mention-context";
import { FormattedAnswer } from "./formatted-answer";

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

describe("FormattedAnswer", () => {
  it("renders headings, lists and bold — with brand highlights inside them", async () => {
    const text = "## Top picks\n- **Acme** leads the field\n- Rivalize is close behind";
    const { host, unmount } = await mount(<FormattedAnswer text={text} entities={entities} />);
    expect(host.querySelectorAll("li")).toHaveLength(2);
    expect(host.querySelector("strong")?.textContent).toBe("Acme");
    const marks = [...host.querySelectorAll("mark")].map((m) => m.textContent);
    expect(marks).toEqual(["Acme", "Rivalize"]);
    // The heading text renders without its ## marker.
    expect(host.textContent).toContain("Top picks");
    expect(host.textContent).not.toContain("##");
    await unmount();
  });

  it("renders markdown links as anchors with the label, not the URL", async () => {
    const { host, unmount } = await mount(
      <FormattedAnswer
        text="- See [Acme docs](https://acme.com/docs) **now**"
        entities={entities}
      />,
    );
    const link = host.querySelector("a");
    expect(link?.textContent).toBe("Acme docs");
    expect(link?.getAttribute("href")).toBe("https://acme.com/docs");
    expect(link?.getAttribute("rel")).toContain("noopener");
    await unmount();
  });

  it("keeps fenced code verbatim and unhighlighted", async () => {
    const { host, unmount } = await mount(
      <FormattedAnswer text={"Use this:\n```\nnpm i Acme\n```\n- done"} entities={entities} />,
    );
    expect(host.querySelector("pre")?.textContent).toBe("npm i Acme");
    expect(host.querySelector("pre mark")).toBeNull();
    await unmount();
  });

  it("falls back to the plain verbatim path for prose with no markdown", async () => {
    const text = "Acme is solid. Nothing fancy here.";
    const { host, unmount } = await mount(<FormattedAnswer text={text} entities={entities} />);
    expect(host.textContent).toBe(text);
    expect([...host.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["Acme"]);
    expect(host.querySelector("li")).toBeNull();
    await unmount();
  });

  it("never lets answer HTML reach the DOM as elements", async () => {
    const hostile = "- **Acme** <img src=x onerror=alert(1)>";
    const { host, unmount } = await mount(<FormattedAnswer text={hostile} entities={entities} />);
    expect(host.querySelector("img")).toBeNull();
    expect(host.textContent).toContain("<img src=x");
    await unmount();
  });
});
