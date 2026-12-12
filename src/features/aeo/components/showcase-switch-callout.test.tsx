import { act } from "react";
import type { ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { ShowcaseSwitchCallout } from "./showcase-switch-callout";
import { SourcesEmpty } from "./reports/source-list";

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

describe("ShowcaseSwitchCallout", () => {
  it("links to the showcase workspace and says it is read-only", async () => {
    const { host, unmount } = await mount(
      <ShowcaseSwitchCallout
        showcase={{
          slug: "vibe-engineering",
          name: "Vibe Engineering",
          href: "/app/vibe-engineering",
        }}
      />,
    );
    const link = host.querySelector<HTMLAnchorElement>('[data-testid="showcase-switch-link"]');
    expect(link?.getAttribute("href")).toBe("/app/vibe-engineering");
    expect(host.textContent).toContain("read-only");
    await unmount();
  });

  it("renders nothing for self-hosters without a showcase", async () => {
    const { host, unmount } = await mount(<ShowcaseSwitchCallout showcase={null} />);
    expect(host.innerHTML).toBe("");
    await unmount();
  });
});

describe("SourcesEmpty (Sources page empty state)", () => {
  it("hides 'Run a check now' for read-only members", async () => {
    const { host, unmount } = await mount(
      <SourcesEmpty mentionCount={0} orgSlug="vibe-engineering" days={30} canRun={false} />,
    );
    expect(host.textContent).not.toContain("Run a check now");
    expect(host.querySelector('a[href$="/monitor"]')).toBeNull();
    await unmount();
  });

  it("shows 'Run a check now' for owners and admins", async () => {
    const { host, unmount } = await mount(
      <SourcesEmpty mentionCount={0} orgSlug="my-brand" days={30} canRun />,
    );
    expect(host.textContent).toContain("Run a check now");
    expect(host.querySelector('a[href="/app/my-brand/monitor"]')).not.toBeNull();
    await unmount();
  });
});
