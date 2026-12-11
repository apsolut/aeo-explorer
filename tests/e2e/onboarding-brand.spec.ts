import { expect, test } from "@playwright/test";

/**
 * Onboarding-to-first-value (plan Step 4): the REAL 4-step wizard walk —
 * profile → workspace → brand → invites — then assert the dashboard reaches
 * "first value": seeded starter prompts (workspace default scan schedule, weekly by default) and the run-first-check
 * gate, without any DB force or __e2eCompleteOnboarding shortcut.
 */
test.use({ storageState: { cookies: [], origins: [] } });

test("brand step seeds owned brand + three weekly starter prompts", async ({ page }) => {
  const e2eHeaders = { "x-e2e-test": "1", "x-playwright-e2e": "onboarding-brand" };
  await page.context().clearCookies();
  const unique = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const email = `e2e-brand-${unique}@test.local`;

  // Fresh signup (same hardened pattern as helpers.loginOrSignupAndOnboard,
  // but WITHOUT the DB-force onboard — this test exercises the real wizard).
  await page.goto("/auth/sign-up", { waitUntil: "domcontentloaded", extraHTTPHeaders: e2eHeaders });
  await expect(page.getByText(/create your aeo explorer account/i)).toBeVisible({
    timeout: 30000,
  });
  await page.getByLabel(/^name$/i).fill("Brand Tester");
  await page.getByLabel(/^email$/i).fill(email);
  await page.getByLabel(/^password$/i).fill("E2ePassw0rd!99");
  await page.getByTestId("sign-up-submit").click({ timeout: 15000 });
  await page.waitForURL(/\/(onboarding|app)/, { timeout: 45000 });

  // E2E_DEV bypasses the onboarding gate on /app — enter the wizard explicitly.
  if (!page.url().includes("/onboarding")) {
    await page.goto("/onboarding", { waitUntil: "domcontentloaded" });
  }
  await expect(page.getByText(/step 1 of 4/i)).toBeVisible({ timeout: 30000 });

  // Step 1 — profile
  await page.getByTestId("onboarding-continue").click();

  // Step 2 — workspace (defaults are fine)
  await expect(page.getByText(/step 2 of 4/i)).toBeVisible({ timeout: 15000 });
  await page.getByTestId("onboarding-continue").click();

  // Step 3 — brand (the new step)
  await expect(page.getByText(/step 3 of 4/i)).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/which brand are we tracking/i)).toBeVisible();
  await page.getByTestId("onboarding-brand-name").fill("BrandCo");
  await page.getByTestId("onboarding-brand-category").fill("project management software");
  await page.getByTestId("onboarding-continue").click();

  // Step 4 — invites (skip)
  await expect(page.getByText(/step 4 of 4/i)).toBeVisible({ timeout: 15000 });
  await page.getByTestId("onboarding-skip-invites").click();

  // Lands on the dashboard…
  await page.waitForURL(/\/app\/[^/]+$/, { timeout: 60000 });

  // …at the run-first-check gate (queries exist, no runs yet)…
  await expect(page.getByText(/run your first (visibility )?check/i)).toBeVisible({
    timeout: 45000,
  });

  // …with the category-phrased starter prompts seeded and honestly marked never-run.
  await expect(
    page.getByText("What is the best project management software?", { exact: false }),
  ).toBeVisible({ timeout: 30000 });
  await expect(
    page.getByText("What are the best alternatives to BrandCo?", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText(/never run/i).first()).toBeVisible();
});
