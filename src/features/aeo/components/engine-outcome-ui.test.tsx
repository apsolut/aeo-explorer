(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { EngineOutcomeNotice } from "./engine-answers";
import { RecentEngineErrors } from "./recent-engine-errors";

async function render(node: ReactElement) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(node);
  });
  const leaf = (text: string) =>
    ([...host.querySelectorAll("*")].find(
      (e) => e.children.length === 0 && e.textContent?.trim() === text,
    ) as HTMLElement | undefined) ?? null;
  const byId = (id: string) =>
    host.querySelector('[data-testid="' + id + '"]') as HTMLElement | null;
  return {
    container: host,
    getByTestId(id: string) {
      const el = byId(id);
      if (!el) throw new Error("missing " + id);
      return el;
    },
    getByText(text: string) {
      const el = leaf(text);
      if (!el) throw new Error("missing text " + text);
      return el;
    },
    queryByText(text: string) {
      return leaf(text);
    },
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

function leafText(text: string) {
  return (
    ([...document.body.querySelectorAll("*")].find(
      (e) => e.children.length === 0 && e.textContent?.trim() === text,
    ) as HTMLElement | undefined) ?? null
  );
}

const screen = {
  getByText(text: string) {
    const el = leafText(text);
    if (!el) throw new Error("missing text " + text);
    return el;
  },
  queryByText(text: string) {
    return leafText(text);
  },
  getByTestId(id: string) {
    const el = document.body.querySelector('[data-testid="' + id + '"]');
    if (!el) throw new Error("missing " + id);
    return el as HTMLElement;
  },
};

describe("EngineOutcomeNotice", () => {
  it("renders nothing for a real answer", async () => {
    const { container } = await render(
      <EngineOutcomeNotice a={{ simulated: false, providerRoute: "openrouter" }} />,
    );
    expect(container.textContent).toBe("");
  });

  it("labels legacy simulator rows as sample answers that are not scored", async () => {
    await render(<EngineOutcomeNotice a={{ simulated: true, providerRoute: null }} />);
    const notice = screen.getByTestId("engine-outcome-sample");
    expect(notice.textContent).toContain("Sample answer");
    expect(notice.textContent).toContain("Not counted in scores");
  });

  it("shows the friendly failure reason", async () => {
    await render(
      <EngineOutcomeNotice
        a={{ simulated: false, providerRoute: "failed:API key invalid or expired (HTTP 401)" }}
      />,
    );
    expect(screen.getByTestId("engine-outcome-failed").textContent).toContain(
      "Engine failed: API key invalid or expired (HTTP 401)",
    );
  });

  it("shows skipped engines", async () => {
    await render(
      <EngineOutcomeNotice a={{ simulated: false, providerRoute: "skipped:no AI account key" }} />,
    );
    expect(screen.getByTestId("engine-outcome-skipped").textContent).toContain(
      "Skipped: no AI account key",
    );
  });
});

const base = {
  pageSize: 10,
  page: 1,
  pageCount: 1,
  models: ["gemini", "gpt-5.5"],
};

describe("RecentEngineErrors (Settings → AI accounts)", () => {
  it("shows a calm empty state when nothing failed", async () => {
    await render(
      <RecentEngineErrors
        data={{ ...base, rows: [], total: 0, models: [] }}
        orgSlug="acme"
        kind="all"
        model={null}
      />,
    );
    expect(document.body.textContent).toContain("Recent engine errors");
    expect(screen.getByTestId("engine-errors-empty").textContent).toContain(
      "No engine errors recorded",
    );
  });

  it("lists engine, friendly reason and timestamp", async () => {
    await render(
      <RecentEngineErrors
        data={{
          ...base,
          total: 2,
          rows: [
            {
              id: "e1",
              runId: "r1",
              queryId: "q1",
              prompt: "Cursor vs Claude Code?",
              model: "gemini",
              kind: "failed",
              reason: "API key invalid or expired (HTTP 401)",
              at: 1797543115,
            },
            {
              id: "e2",
              runId: "r1",
              queryId: "q1",
              prompt: "Cursor vs Claude Code?",
              model: "gpt-5.5",
              kind: "skipped",
              reason: "no AI account key",
              at: 1797543115,
            },
          ],
        }}
        orgSlug="acme"
        kind="all"
        model={null}
      />,
    );
    const list = screen.getByTestId("engine-errors-list");
    expect(list.querySelectorAll("li")).toHaveLength(2);
    expect(list.textContent).toContain("API key invalid or expired (HTTP 401)");
    expect(list.textContent).toContain("no AI account key");
    expect(list.textContent).toContain("Failed");
    expect(list.textContent).toContain("Skipped");
    expect(list.querySelector("time")?.getAttribute("dateTime")).toBe(
      new Date(1797543115 * 1000).toISOString(),
    );
    expect(screen.getByTestId("engine-errors-range").textContent).toContain("Showing 1–2 of 2");
    // Filters are offered; no pager needed for one page.
    expect(screen.getByTestId("engine-errors-filters")).toBeTruthy();
    expect(screen.queryByText("Older")).toBeNull();
  });

  it("paginates when there are more than 10 errors", async () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      id: `e${i}`,
      runId: "r",
      queryId: null,
      prompt: null,
      model: "gemini",
      kind: "failed" as const,
      reason: "Rate limited by provider (HTTP 429)",
      at: 1797543115,
    }));
    await render(
      <RecentEngineErrors
        data={{ ...base, rows, total: 23, page: 1, pageCount: 3 }}
        orgSlug="acme"
        kind="failed"
        model="gemini"
      />,
    );
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
    const older = screen.getByText("Older").closest("a");
    expect(older?.getAttribute("href")).toContain("errPage=2");
    expect(older?.getAttribute("href")).toContain("errKind=failed");
    expect(older?.getAttribute("href")).toContain("errEngine=gemini");
  });
});
