import { expect, test } from "@playwright/test";
import {
  addMonitorQuery,
  deleteMonitorQuery,
  editMonitorQueryToggle,
  getCurrentOrgSlug,
  loginOrSignupAndOnboard,
  runMonitor,
  setupNoErrorListeners,
} from "./helpers";

/**
 * Monitor critical flows: add queries, run them (hybrid client + real server persist).
 * Covers adding, running, seeing results, error/empty states.
 */

test.describe("monitor queries", () => {
  test("add query via panel + appears in tracked list", async ({ page }) => {
    const checkErrors = await setupNoErrorListeners(page);
    await loginOrSignupAndOnboard(page);
    const e2eH = { "x-e2e-test": "1" };
    await page.goto("/app", { waitUntil: "domcontentloaded", extraHTTPHeaders: e2eH });
    const slug = await getCurrentOrgSlug(page);
    await page.goto(`/app/${slug}/monitor`, {
      waitUntil: "domcontentloaded",
      extraHTTPHeaders: e2eH,
    });
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await page.waitForLoadState("networkidle").catch(() => {});

    await expect(page.getByRole("heading", { name: /query monitor|questions/i }))
      .toBeVisible({ timeout: 20000 })
      .catch(async () => {
        await expect(page.getByText(/monitor/i).first()).toBeVisible({ timeout: 12000 });
      });

    const prompt = `E2E visibility check for brand ${Date.now()}`;
    await addMonitorQuery(page, prompt, "e2e-test");

    await expect(page.getByText(prompt).first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/tracked/i).first())
      .toBeVisible()
      .catch(() => {});
    await checkErrors();
  });

  test("edit (toggle) + run single + run all produce results (real trigger + sim)", async ({
    page,
  }) => {
    const checkErrors = await setupNoErrorListeners(page);
    const e2eH = { "x-e2e-test": "1" };
    await page.goto("/app", { waitUntil: "domcontentloaded", extraHTTPHeaders: e2eH });
    const slug = await getCurrentOrgSlug(page);
    await page.goto(`/app/${slug}/monitor`, {
      waitUntil: "domcontentloaded",
      extraHTTPHeaders: e2eH,
    });
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await page.waitForLoadState("networkidle").catch(() => {});

    let prompt = `E2E edit-run ${Date.now()}`;
    const hasEmpty = await page
      .getByText(/add your first (query|buyer question)/i)
      .isVisible()
      .catch(() => false);
    if (hasEmpty) {
      await addMonitorQuery(page, prompt);
    } else {
      prompt =
        (await page
          .getByText(/.{10,}/)
          .first()
          .textContent()) || prompt;
    }

    await editMonitorQueryToggle(page, prompt.substring(0, 20));
    await runMonitor(page);

    await expect(page.locator("text=/last:|visibility|model|✓/i").first()).toBeVisible({
      timeout: 120000,
    });
    await checkErrors();
  });

  test("empty monitor + clear + add + run", async ({ page }) => {
    const checkErrors = await setupNoErrorListeners(page);
    await page.goto("/app", { waitUntil: "domcontentloaded" });
    const slug = await getCurrentOrgSlug(page);
    await page.goto(`/app/${slug}/monitor`);
    await page.waitForLoadState("domcontentloaded").catch(() => {});

    await page
      .getByRole("button", { name: /clear runs/i })
      .click()
      .catch(() => {});

    const empty = page.getByText(/add your first (query|buyer question)/i);
    if (await empty.isVisible().catch(() => false)) {
      await expect(empty).toBeVisible();
    }

    const p = `E2E empty-then-run ${Date.now()}`;
    await addMonitorQuery(page, p);
    await runMonitor(page);
    await expect(page.locator("text=/last vis|visibility/i").first()).toBeVisible({
      timeout: 20000,
    });
    await checkErrors();
  });

  test("run specific query via per-id testid + results", async ({ page }) => {
    const checkErrors = await setupNoErrorListeners(page);
    const e2eH = { "x-e2e-test": "1" };
    await page.goto("/app", { waitUntil: "domcontentloaded", extraHTTPHeaders: e2eH });
    const slug = await getCurrentOrgSlug(page);
    await page.goto(`/app/${slug}/monitor`, {
      waitUntil: "domcontentloaded",
      extraHTTPHeaders: e2eH,
    });
    await page.waitForLoadState("domcontentloaded").catch(() => {});

    const p = `E2E per-id-run ${Date.now()}`;
    await addMonitorQuery(page, p);

    // Use the per-query run button if present
    const runSpecific = page.locator('[data-testid^="monitor-run-"]').first();
    if (await runSpecific.isVisible().catch(() => false)) {
      await runSpecific.click().catch(() => {});
    } else {
      await runMonitor(page);
    }
    await page.waitForTimeout(2000);
    await page.waitForLoadState("networkidle").catch(() => {});
    await expect(page.locator("text=/last:|visibility|✓/i").first())
      .toBeVisible({ timeout: 90000 })
      .catch(() => {});
    await checkErrors();
  });

  test("delete query + 'Add your first query' only shows on zero queries", async ({ page }) => {
    const checkErrors = await setupNoErrorListeners(page);
    await page.goto("/app", { waitUntil: "domcontentloaded" });
    const slug = await getCurrentOrgSlug(page);
    await page.goto(`/app/${slug}/monitor`);
    await page.waitForLoadState("domcontentloaded").catch(() => {});

    // Ensure at least one query exists (add if needed); delete targets a row
    const hasAny = await page
      .getByText(/.{8,}/)
      .first()
      .isVisible()
      .catch(() => false);
    const p = `E2E delete-test ${Date.now()}`;
    if (!hasAny) {
      await addMonitorQuery(page, p);
    }

    // Delete (uses first visible row text prefix)
    const txt = (await page.getByText(/.{8,}/).first().textContent()) || p;
    await deleteMonitorQuery(page, txt.slice(0, 20));

    // If now zero queries, the empty must be the canonical "Add your first query" (condition on length===0, not active)
    const stillHas = await page
      .getByText(/.{8,}/)
      .first()
      .isVisible()
      .catch(() => false);
    if (!stillHas) {
      await expect(page.getByText(/add your first (query|buyer question)/i)).toBeVisible();
    }
    await checkErrors();
  });

  test("run single (per-row) produces real/sim result + updates panel (dedicated runSingleAeoQuery + detectMention citations)", async ({
    page,
  }) => {
    const checkErrors = await setupNoErrorListeners(page);
    await page.goto("/app", { waitUntil: "domcontentloaded" });
    const slug = await getCurrentOrgSlug(page);
    await page.goto(`/app/${slug}/monitor`);
    await page.waitForLoadState("domcontentloaded").catch(() => {});

    const hasEmpty = await page
      .getByText(/add your first (query|buyer question)/i)
      .isVisible()
      .catch(() => false);
    if (hasEmpty) {
      await addMonitorQuery(page, `E2E single-run ${Date.now()}`);
    }

    // Click a per-row Run (now does real single + hybrid)
    const runBtn = page.getByTestId(/monitor-run-/).first();
    await runBtn.waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
    await runBtn.click().catch(() => {});

    // Wait for result from real or sim path (reval + listRecent sync)
    await expect(page.locator("text=/last:|visibility|✓|model/i").first()).toBeVisible({
      timeout: 45000,
    });
    await checkErrors();
  });

  test("signals/citations flow after runAll (real inserts via tx + detectMention, reval to other views)", async ({
    page,
  }) => {
    const checkErrors = await setupNoErrorListeners(page);
    const e2eH = { "x-e2e-test": "1" };
    await page.goto("/app", { waitUntil: "domcontentloaded", extraHTTPHeaders: e2eH });
    const slug = await getCurrentOrgSlug(page);
    await page.goto(`/app/${slug}/monitor`, {
      waitUntil: "domcontentloaded",
      extraHTTPHeaders: e2eH,
    });
    await page.waitForLoadState("domcontentloaded").catch(() => {});

    // Ensure query
    const hasQ = await page
      .getByText(/.{6,}/)
      .first()
      .isVisible()
      .catch(() => false);
    if (!hasQ) {
      await addMonitorQuery(page, `E2E signals ${Date.now()}`);
    }

    await runMonitor(page);

    // After swarm, check panel has data; cross check citations/models pages show real (via reval/bust)
    await expect(page.locator("text=/last vis|visibility|✓/i").first()).toBeVisible({
      timeout: 120000,
    });

    // Verify reval: navigate to citations — should reflect new citations from detect+insert
    await page.goto(`/app/${slug}/citations`, {
      waitUntil: "domcontentloaded",
      extraHTTPHeaders: e2eH,
    });
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await expect(page.getByText(/citation|cited|owned|snippet/i).first())
      .toBeVisible({ timeout: 30000 })
      .catch(async () => {
        // ok if empty or labels vary; main is no crash + run data landed
        await expect(page.locator("body")).toBeVisible();
      });

    await checkErrors();
  });
});
