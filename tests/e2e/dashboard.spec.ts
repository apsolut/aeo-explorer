import { expect, test } from "@playwright/test";
import {
  addMonitorQuery,
  expectAllDashboardWidgets,
  getCurrentOrgSlug,
  loginOrSignupAndOnboard,
  navigateToActionPlans,
  navigateToCitations,
  runMonitor,
  setupNoErrorListeners,
} from "./helpers";

/**
 * Dashboard loading + production scenarios (logged-in redirects, data/empty states).
 * Self-contained login for tolerance when SKIP_GLOBAL_SETUP=1 (avoids global conn flakes + precompile races).
 */

test.describe("dashboard", () => {
  test("loads main dashboard after login/onboarding (real ctx path) + ALL widgets", async ({
    page,
  }) => {
    // Debug: capture browser console and page errors to verify dashboard segments
    page.on("console", (msg) => {
      const type = msg.type();
      if (type === "error" || type === "warning") {
        console.log(`[BROWSER ${type.toUpperCase()}] ${msg.text()}`);
      }
    });
    page.on("pageerror", (err) => {
      console.log("[PAGE ERROR]", err.message, err.stack);
    });

    const checkErrors = await setupNoErrorListeners(page);
    await loginOrSignupAndOnboard(page);
    const e2eH = { "x-e2e-test": "1" };

    await page.goto("/app", { waitUntil: "domcontentloaded", extraHTTPHeaders: e2eH });
    await page.waitForURL(/\/app\//, { timeout: 30000 });
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await page.waitForLoadState("networkidle").catch(() => {});

    await expectAllDashboardWidgets(page);

    // Key production elements + testids from dash
    await expect(
      page
        .getByText(
          /add first query → \/monitor|Add first query → \/monitor|monitor|visibility|AEO Dashboard/i,
        )
        .first(),
    ).toBeVisible({ timeout: 12000 });

    await expect(page.getByTestId("kpi-card").first()).toBeAttached();
    await expect(page.getByTestId("empty-state").first()).toBeAttached();

    // No 404s on main nav links
    const links = [
      "/monitor",
      "/citations",
      "/models",
      "/competitors",
      "/action-plans",
      "/visibility",
      "/activity",
    ];
    const slug = await getCurrentOrgSlug(page);
    for (const l of links) {
      const href = `/app/${slug}${l}`;
      await expect(page.locator(`a[href="${href}"]`).first()).toBeAttached({ timeout: 10000 });
    }
    await checkErrors();
  });

  test("real data vs empty states: dashboard gracefully handles both", async ({ page }) => {
    const checkErrors = await setupNoErrorListeners(page);
    await page.goto("/app", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/app\//, { timeout: 12000 });

    // Empty path indicators present or data
    const emptyOrData = [/add first query → \/monitor|visibility|kpi|share of voice|Action Plans/i];
    for (const re of emptyOrData) {
      await expect(page.getByText(re).first()).toBeVisible({ timeout: 10000 });
    }
    // Charts/sections render without crash even empty
    await expect(page.locator("main")).toBeVisible();
    await checkErrors();
  });

  test("logged-in redirect from root marketing or auth pages to workspace", async ({ page }) => {
    const checkErrors = await setupNoErrorListeners(page);
    await page.goto("/auth/sign-in", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/app\//, { timeout: 12000 });
    await checkErrors();
  });

  test("navigates to subpages without 404 (models, competitors, monitor) + widgets", async ({
    page,
  }) => {
    const checkErrors = await setupNoErrorListeners(page);
    const e2eH = { "x-e2e-test": "1" };
    await page.goto("/app", { waitUntil: "domcontentloaded", extraHTTPHeaders: e2eH });
    const slug = await getCurrentOrgSlug(page);

    for (const route of [
      "models",
      "competitors",
      "monitor",
      "settings/ai-models",
      "citations",
      "action-plans",
    ]) {
      await page.goto(`/app/${slug}/${route}`, {
        waitUntil: "domcontentloaded",
        extraHTTPHeaders: e2eH,
      });
      await page.waitForLoadState("domcontentloaded").catch(() => {});
      await expect(page.locator("main").first()).toBeVisible({ timeout: 15000 });
      expect(page.url()).not.toContain("/auth/sign-in");
    }
    await checkErrors();
  });

  test("full nav to citations + action-plans from dashboard + load widgets", async ({ page }) => {
    const checkErrors = await setupNoErrorListeners(page);
    await page.goto("/app", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/app\//, { timeout: 12000 });

    await navigateToCitations(page);
    await expect(page.getByText(/Citations|All citations/i).first()).toBeVisible();

    await navigateToActionPlans(page);
    await expect(
      page.getByText(/Weekly Action Plan|Action Plans|Next steps/i).first(),
    ).toBeVisible();

    // Back to dashboard all widgets
    await page.goto("/app");
    await page.waitForURL(/\/app\//);
    await expectAllDashboardWidgets(page);
    await checkErrors();
  });
});
