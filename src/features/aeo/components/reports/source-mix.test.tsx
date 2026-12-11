import { act } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";

import { brandVoiceCopy } from "@/features/aeo/lib/brand-voice";
import { SourceMix } from "./source-mix";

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

describe("SourceMix", () => {
  it("renders stacked-bar segments and matching legend values", async () => {
    const { host, unmount } = await mount(
      <SourceMix
        sources={[
          { domain: "g2.com", citations: 2 },
          { domain: "reddit.com", citations: 1 },
        ]}
        voice={brandVoiceCopy("you")}
      />,
    );

    const review = host.querySelector<HTMLElement>('[data-testid="source-mix-segment-review"]');
    const forum = host.querySelector<HTMLElement>('[data-testid="source-mix-segment-forum"]');
    expect(review?.title).toBe("Review sites — 2 citations (67%)");
    expect(review?.style.width).toBe("67%");
    expect(forum?.title).toBe("Forums & Q&A — 1 citations (33%)");
    expect(forum?.style.width).toBe("33%");

    const legend = host.querySelector('[aria-label="Source mix legend"]');
    expect(legend?.textContent).toContain("Review sites67%2 citationstop: g2.com");
    expect(legend?.textContent).toContain("Forums & Q&A33%1 citationtop: reddit.com");
    expect(host.textContent).toContain("Where the engines got their information");
    await unmount();
  });

  it("footnotes redirects and renders the canonical empty state when nothing is attributable", async () => {
    const { host, unmount } = await mount(
      <SourceMix
        sources={[
          {
            domain: "google.com",
            citations: 9,
            sampleUrl: "https://google.com/url?q=https%3A%2F%2Fexample.com",
          },
        ]}
        voice={brandVoiceCopy("main")}
      />,
    );

    expect(host.querySelector('[data-testid="empty-state"]')).not.toBeNull();
    expect(host.textContent).toContain("No cited sources yet");
    expect(host.textContent).toContain("Sources appear once engines cite URLs in their answers.");
    expect(host.textContent).toContain(
      "1 source was a provider redirect link and could not be attributed to a publisher.",
    );
    await unmount();
  });
});
