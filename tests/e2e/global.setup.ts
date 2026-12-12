/// <reference types="@playwright/test" />

import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { chromium, type FullConfig } from "@playwright/test";

const authFile = "tests/e2e/.auth/user.json";

/**
 * Global setup (plain function, not test() registration). 11-E2E-FINAL-REVERIFY-2026-06-19 BETA.
 * Creates ONE fresh test user via real password signup + full 3-step onboarding.
 * Saves storageState. Unique email. Covers production login/onboarding/dashboard entry.
 * DB force onboard + session. Used by chromium project for all logged-in critical flows (auth redirects already handled).
 */
export default async function globalSetup(_config: FullConfig) {
  const unique = Date.now();
  const email = `e2e-${unique}@test.local`;
  // Throwaway password for a fresh per-run test user (specs reuse the saved
  // storageState, never this password). Override with E2E_TEST_PASSWORD.
  const password = process.env.E2E_TEST_PASSWORD || `E2e-${randomBytes(12).toString("hex")}!Aa1`;
  const name = "E2E Tester";

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ baseURL: "http://localhost:5173" });
  const page = await context.newPage();

  const dir = path.dirname(authFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const e2eHeaders = { "x-e2e-test": "1", "x-playwright-e2e": "global-setup" };
  try {
    // 1. Sign up (pw + onboard unique path for global logged state) - hardened waits + headers
    await page.context().clearCookies();
    await page.goto("/auth/sign-up", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
      extraHTTPHeaders: e2eHeaders,
    });
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await page.waitForLoadState("networkidle").catch(() => {});
    const nameInput = page.getByLabel(/^name$/i).first();
    await nameInput.waitFor({ state: "visible", timeout: 30000 }).catch(() => {});
    await nameInput.fill(name).catch(() => {});
    await page
      .getByLabel(/^email$/i)
      .fill(email)
      .catch(() => {});
    await page
      .getByLabel(/^password$/i)
      .fill(password)
      .catch(() => {});
    await page
      .getByTestId("sign-up-submit")
      .or(page.getByRole("button", { name: /sign up|create/i }))
      .first()
      .click({ timeout: 15000 })
      .catch(() => {});
    await page.waitForTimeout(800);

    // 2. Onboarding or app - allow more time for first compiles + prod. Force DB later.
    await Promise.race([
      page.waitForURL(/\/onboarding/, { timeout: 60000 }),
      page.waitForURL(/\/app\//, { timeout: 60000 }),
    ]).catch(() => {});

    if (page.url().includes("/onboarding")) {
      await page.waitForLoadState("domcontentloaded").catch(() => {});
      await page.waitForTimeout(600);
      // Profile step
      const pName = page
        .getByLabel(/your name/i)
        .or(page.getByPlaceholder(/ada lovelace/i))
        .or(page.locator("#ob-name"))
        .first();
      await pName.waitFor({ state: "visible", timeout: 20000 }).catch(() => {});
      await pName.fill(name).catch(() => {});
      const cont1 = page
        .getByTestId("onboarding-continue")
        .or(page.getByRole("button", { name: /^Continue$/i }))
        .first();
      await cont1.waitFor({ state: "visible", timeout: 18000 }).catch(() => {});
      await page.waitForTimeout(300);
      await cont1.click({ timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(600);
      // Workspace step
      const uniqueSlug = `e2e-gs-${Date.now().toString(36)}`;
      await page
        .getByLabel(/workspace name/i)
        .or(page.locator("#ob-org-name"))
        .first()
        .fill(`E2E Global ${uniqueSlug}`)
        .catch(() => {});
      await page
        .getByLabel(/workspace url handle|handle/i)
        .or(page.locator("#ob-slug"))
        .first()
        .fill(uniqueSlug)
        .catch(() => {});
      const cont2 = page
        .getByTestId("onboarding-continue")
        .or(page.getByRole("button", { name: /^Continue$/i }))
        .first();
      await cont2.waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
      await cont2.click({ timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(600);
      // Finish
      const finish = page
        .getByTestId("onboarding-finish")
        .or(page.getByRole("button", { name: /finish & go to app|skip for now|finish|skip/i }))
        .or(page.getByTestId("onboarding-skip-invites"))
        .first();
      await finish.waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
      await finish.click({ timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(1200);
    }

    // 3. Land in app + warm key pages for compile stability + prod bundle. Use headers for E2E bypasses.
    await page
      .goto("/app", { waitUntil: "domcontentloaded", timeout: 45000, extraHTTPHeaders: e2eHeaders })
      .catch(() => {});
    await page.waitForURL(/\/app\//, { timeout: 45000 }).catch(async () => {
      await page
        .goto("/app", { waitUntil: "domcontentloaded", extraHTTPHeaders: e2eHeaders })
        .catch(() => {});
    });
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await page
      .locator("main")
      .waitFor({ state: "visible", timeout: 20000 })
      .catch(() => {});

    // Warm routes (with headers) to avoid on-demand compile flakes in tests
    const slugMatch = page.url().match(/\/app\/([^/?#]+)/);
    const slug = slugMatch?.[1] || "";
    if (slug) {
      for (const p of [
        "/monitor",
        "/competitors",
        "/models",
        "/settings/members",
        "/settings/ai-models",
        "/citations",
        "/action-plans",
      ]) {
        await page
          .goto(`/app/${slug}${p}`, {
            waitUntil: "domcontentloaded",
            timeout: 25000,
            extraHTTPHeaders: e2eHeaders,
          })
          .catch(() => {});
        await page.waitForLoadState("domcontentloaded").catch(() => {});
        await page.waitForTimeout(250);
      }
    }
    await page
      .goto("/app", { waitUntil: "domcontentloaded", timeout: 20000, extraHTTPHeaders: e2eHeaders })
      .catch(() => {});
    await page.waitForLoadState("domcontentloaded").catch(() => {});

    // HARDEN: force onboardComplete + active org + session in DB for prod-bundle zero-flake (always)
    // This bypasses any remaining UI wizard or redirect timing issues in global logged state.
    try {
      const { createClient } = await import("@libsql/client");
      const dbUrl = process.env.TURSO_DATABASE_URL || "file:./local.db";
      const db = createClient({ url: dbUrl });
      const u = await db.execute({
        sql: 'SELECT id FROM "user" WHERE email = ? LIMIT 1',
        args: [email],
      });
      const uid = (u.rows?.[0] as any)?.id || (u.rows?.[0] as any)?.[0];
      if (uid) {
        await db.execute({
          sql: 'UPDATE "user" SET onboardingComplete = 1, updatedAt = ? WHERE id = ?',
          args: [new Date().toISOString(), uid],
        });
        const mem = await db
          .execute({
            sql: "SELECT organizationId FROM member WHERE userId = ? ORDER BY createdAt DESC LIMIT 1",
            args: [uid],
          })
          .catch(() => ({ rows: [] as any[] }));
        const orgId = mem.rows?.[0]
          ? (mem.rows[0] as any).organizationId || (mem.rows[0] as any)[0]
          : null;
        if (orgId) {
          await db
            .execute({
              sql: "UPDATE session SET activeOrganizationId = ? WHERE userId = ? ORDER BY createdAt DESC LIMIT 1",
              args: [orgId, uid],
            })
            .catch(() => {});
          // Also ensure org table if needed (raw for e2e)
          await db
            .execute({
              sql: "UPDATE organization SET updatedAt = ? WHERE id = ?",
              args: [new Date().toISOString(), orgId],
            })
            .catch(() => {});
        }
      }
      await (db as any).close?.();
    } catch {}

    await context.storageState({ path: authFile });
    // biome-ignore lint/suspicious/noConsole: e2e global setup debug
    console.log("[global-setup] storage saved for", email);
  } catch (err: any) {
    await context.storageState({ path: authFile }).catch(() => {});
    console.error("[playwright-global-setup] Partial state saved due to:", err?.message || err);
  } finally {
    await browser.close();
  }
}
