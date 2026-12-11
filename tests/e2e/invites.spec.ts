import { expect, test } from "@playwright/test";
import {
  getCurrentOrgSlug,
  getLatestInvitationIdForEmail,
  loginOrSignupAndOnboard,
  sendInvite,
  setupNoErrorListeners,
} from "./helpers";

/**
 * Team invites critical flow: accept page states, sign-in/up links with next preserved.
 * Full invite creation is in members settings; here focus auth-boundary + error paths.
 * Production: invitation links contain invitationId + email; unauth prompts sign in.
 */

test.describe("team invites - unauth states", () => {
  test.use({ storageState: { cookies: [], origins: [] } }); // unauth context

  test("accept invite with valid looking params shows signin CTA when no session", async ({
    page,
  }) => {
    const checkErrors = await setupNoErrorListeners(page);
    const inviteUrl = "/auth/accept-invite?invitationId=inv_123456&email=teammate%40test.com";
    await page.goto(inviteUrl);

    await expect(
      page.getByTestId("accept-invite-title").or(page.getByText(/accept workspace invitation/i)),
    ).toBeVisible();
    await expect(page.getByText(/teammate@test.com/i)).toBeVisible();

    // No session -> shows sign in / create account CTAs that preserve next
    await expect(page.getByRole("link", { name: /sign in/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /create account/i })).toBeVisible();

    const signinHref = await page.getByRole("link", { name: /sign in/i }).getAttribute("href");
    expect(signinHref).toContain("accept-invite");
    expect(signinHref).toContain("invitationId");
    await checkErrors();
  });

  test("invite accept action requires session (server enforced)", async ({ page }) => {
    const checkErrors = await setupNoErrorListeners(page);
    await page.goto("/auth/accept-invite?invitationId=inv_e2e");
    // UI shows prompt to sign in
    await expect(page.getByText(/sign in \(or create/i)).toBeVisible();
    await checkErrors();
  });
});

test.describe("team invites - send + accept (logged in org owner)", () => {
  // Self-contained: loginOrSignupAndOnboard inside (no hard dep on global storage for zero-flake; works with SKIP_GLOBAL_SETUP)

  test("send invite from members settings + accept with new account", async ({ page, context }) => {
    const checkErrors = await setupNoErrorListeners(page);
    // Fresh login for owner (ensures onboarded state independent of global setup)
    await loginOrSignupAndOnboard(page);
    const e2eH = { "x-e2e-test": "1" };
    await page.goto("/app", { waitUntil: "domcontentloaded", extraHTTPHeaders: e2eH });
    const slug = await getCurrentOrgSlug(page);
    await page.goto(`/app/${slug}/settings/members`, {
      waitUntil: "domcontentloaded",
      extraHTTPHeaders: e2eH,
    });

    // Members page should render invite form (owner canManage=true)
    await expect(page.getByRole("heading", { name: /members/i })).toBeVisible();
    // Non-owner guard: form visible only when canManage; here owner so present
    await expect(page.getByLabel(/Invite by email/i)).toBeVisible();

    const inviteEmail = `invitee-${Date.now()}@aeo-test.local`;
    await sendInvite(page, inviteEmail, "member");

    // Lookup real invitationId from DB (production like)
    await page.waitForTimeout(600); // allow tx persist
    const invitationId = await getLatestInvitationIdForEmail(inviteEmail);
    expect(invitationId, "invitation must exist after send").toBeTruthy();

    // Now in a fresh unauth context: visit accept, create account for that email, accept
    const invitePage = await context.newPage();
    const inviteCheck = await setupNoErrorListeners(invitePage);
    const acceptUrl = `/auth/accept-invite?invitationId=${invitationId}&email=${encodeURIComponent(inviteEmail)}`;
    await invitePage.goto(acceptUrl, { waitUntil: "domcontentloaded" });

    await expect(
      invitePage
        .getByTestId("accept-invite-title")
        .or(invitePage.getByText(/accept workspace invitation/i)),
    ).toBeVisible();
    // Since no session, shows CTAs
    await expect(invitePage.getByRole("link", { name: /create account/i })).toBeVisible();

    // Go create account (preserves next via link)
    const createHref = await invitePage
      .getByRole("link", { name: /create account/i })
      .getAttribute("href");
    await invitePage.goto(createHref || `/auth/sign-up?next=${encodeURIComponent(acceptUrl)}`);

    // Fill signup for the invited email
    await invitePage.getByLabel(/^name$/i).fill("Invitee Tester");
    await invitePage.getByLabel(/^email$/i).fill(inviteEmail);
    await invitePage.getByLabel(/^password$/i).fill("E2eInvitePass123!");
    await invitePage
      .getByTestId("sign-up-submit")
      .or(invitePage.getByRole("button", { name: /sign up/i }))
      .first()
      .click();

    // May hit onboarding or direct to accept page again (session now)
    await invitePage.waitForURL(/\/(onboarding|auth\/accept|app)/, { timeout: 30000 });

    if (invitePage.url().includes("/onboarding")) {
      await invitePage
        .getByTestId("onboarding-continue")
        .or(invitePage.getByRole("button", { name: /^Continue$/i }))
        .first()
        .click();
      await invitePage.waitForTimeout(300);
      await invitePage
        .getByTestId("onboarding-continue")
        .or(invitePage.getByRole("button", { name: /^Continue$/i }))
        .first()
        .click();
      await invitePage.waitForTimeout(300);
      // Finish step (invite) - supports empty invites or explicit skip
      await invitePage
        .getByTestId("onboarding-finish")
        .or(
          invitePage.getByRole("button", { name: /finish & go to app|skip for now|finish|skip/i }),
        )
        .or(invitePage.getByTestId("onboarding-skip-invites"))
        .first()
        .click();
      await invitePage.waitForTimeout(400);
    }

    // If landed on accept, click accept
    if (invitePage.url().includes("accept-invite")) {
      await invitePage.getByRole("button", { name: /accept invitation/i }).click();
    }

    await invitePage.waitForURL(/\/app\//, { timeout: 15000 });
    // At minimum, not on auth error
    expect(invitePage.url()).not.toContain("/auth/sign-in");

    await inviteCheck();
    await invitePage.close();
    await checkErrors();
  });

  test("onboarding complete redirects to dashboard (not stuck)", async ({ page }) => {
    const checkErrors = await setupNoErrorListeners(page);
    // Self contained: login fully (which completes onboard)
    await loginOrSignupAndOnboard(page);
    await page.goto("/onboarding", { waitUntil: "domcontentloaded" });
    // Should bounce to app (layout + page gate)
    await page.waitForURL(/\/app\//, { timeout: 12000 });
    await expect(page).toHaveURL(/\/app\//);
    await checkErrors();
  });

  test("accept invite when already logged in shows accept button (no signin prompt)", async ({
    page,
  }) => {
    const checkErrors = await setupNoErrorListeners(page);
    // Self contained logged session (no global dep)
    await loginOrSignupAndOnboard(page);
    await page.goto("/app", { waitUntil: "domcontentloaded" });
    const _slug = await getCurrentOrgSlug(page);
    // To test accept UI when session present, we can visit accept and assert button is rendered for session case
    await page.goto("/auth/accept-invite?invitationId=dummy_logged&email=test@example.com");
    // When session present, the accept button should be there (even if dummy id will error on click)
    await expect(page.getByRole("button", { name: /accept invitation/i })).toBeVisible({
      timeout: 8000,
    });
    // No sign-in prompt when session present (non-owner or owner same)
    await expect(page.getByText(/sign in \(or create/i)).not.toBeVisible();
    await checkErrors();
  });
});
