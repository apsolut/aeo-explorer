// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";
import { createAuth } from "./create-auth";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-auth-test-"));
const dbFileUrl = `file:${path.join(tempDir, "auth.db").replaceAll("\\", "/")}`;

const client = createClient({ url: dbFileUrl });
const db = drizzle({ client, schema, casing: "snake_case" });
const auth = createAuth(db);

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // Windows may briefly hold the native handle; leftover temp file is harmless.
  }
});

describe("sign-up auto-org hook (phase 2)", () => {
  it("creates a personal org with owner membership and activates it on the session", async () => {
    const res = await auth.api.signUpEmail({
      body: { name: "Ada Lovelace", email: "ada@example.com", password: "password-123" },
    });
    expect(res.user.id).toBeTruthy();

    const orgs = await db.select().from(schema.organization);
    expect(orgs).toHaveLength(1);
    expect(orgs[0]?.name).toBe("Ada's workspace");
    expect(orgs[0]?.slug).toBe("adas-workspace");
    expect(orgs[0]?.mode).toBe("personal");
    expect(orgs[0]?.plan).toBe("free");

    const members = await db
      .select()
      .from(schema.member)
      .where(eq(schema.member.userId, res.user.id));
    expect(members).toHaveLength(1);
    expect(members[0]?.role).toBe("owner");
    expect(members[0]?.organizationId).toBe(orgs[0]?.id);

    const sessions = await db
      .select()
      .from(schema.session)
      .where(eq(schema.session.userId, res.user.id));
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions[0]?.activeOrganizationId).toBe(orgs[0]?.id);
  });

  it("second user with a colliding name gets a suffixed slug", async () => {
    await auth.api.signUpEmail({
      body: { name: "Ada Byron", email: "ada2@example.com", password: "password-123" },
    });
    const orgs = await db.select().from(schema.organization);
    const slugs = orgs.map((o) => o.slug).sort();
    expect(slugs).toEqual(["adas-workspace", "adas-workspace-2"]);
  });

  it("invitation lifecycle: owner invites, invitee accepts and becomes a member", async () => {
    // Owner signs in to get a request context with a session cookie.
    const ownerSignIn = await auth.api.signInEmail({
      body: { email: "ada@example.com", password: "password-123" },
      returnHeaders: true,
    });
    const ownerCookie = ownerSignIn.headers.get("set-cookie") ?? "";
    const [orgRow] = await db
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.slug, "adas-workspace"));
    expect(orgRow).toBeDefined();
    if (!orgRow) throw new Error("org missing");

    const invitation = await auth.api.createInvitation({
      body: { email: "grace@example.com", role: "member", organizationId: orgRow.id },
      headers: { cookie: ownerCookie },
    });
    expect(invitation?.id).toBeTruthy();
    if (!invitation) throw new Error("invitation missing");

    // Brand-new user signs up with the invited email, then accepts.
    const inviteeSignUp = await auth.api.signUpEmail({
      body: { name: "Grace Hopper", email: "grace@example.com", password: "password-123" },
      returnHeaders: true,
    });
    const inviteeCookie = inviteeSignUp.headers.get("set-cookie") ?? "";
    await auth.api.acceptInvitation({
      body: { invitationId: invitation.id },
      headers: { cookie: inviteeCookie },
    });

    const graceMemberships = await db
      .select({ orgId: schema.member.organizationId, role: schema.member.role })
      .from(schema.member)
      .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
      .where(eq(schema.user.email, "grace@example.com"));
    // Personal org from sign-up + Ada's org from the invitation.
    expect(graceMemberships).toHaveLength(2);
    expect(graceMemberships.some((m) => m.orgId === orgRow.id && m.role === "member")).toBe(true);
  });

  it("sign-in restores the last ACTIVE org, not the latest-joined (supastarter adoption)", async () => {
    // Grace belongs to two orgs (personal + Ada's). Mark Ada's org as her last
    // active, then sign in fresh — the session must restore Ada's org.
    const [adasOrg] = await db
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.slug, "adas-workspace"));
    if (!adasOrg) throw new Error("org missing");
    const [grace] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, "grace@example.com"));
    if (!grace) throw new Error("user missing");

    await db
      .update(schema.user)
      .set({ lastActiveOrganizationId: adasOrg.id })
      .where(eq(schema.user.id, grace.id));

    await auth.api.signInEmail({
      body: { email: "grace@example.com", password: "password-123" },
    });
    const sessions = await db
      .select()
      .from(schema.session)
      .where(eq(schema.session.userId, grace.id));
    const newest = sessions.at(-1);
    expect(newest?.activeOrganizationId).toBe(adasOrg.id);
  });

  it("magic link printed to console signs in a brand-new user end to end (Supabase-local DX)", async () => {
    // 1) Request the link — the dev transport logs it via console.info.
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    await auth.api.signInMagicLink({
      body: { email: "magic@example.com" },
      headers: { origin: "http://localhost:5173" },
    });
    const logged = infoSpy.mock.calls.map((c) => c.join(" ")).join("\n");
    infoSpy.mockRestore();
    const url = logged.match(/http:\/\/localhost:5173\/api\/auth\/magic-link\/verify\?[^\s]+/)?.[0];
    expect(url, "magic link URL must appear in console output").toBeTruthy();

    // 2) Consume the link against the same auth instance.
    const res = await auth.handler(new Request(url as string));
    expect([200, 302]).toContain(res.status);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/session/i);

    // 3) New user exists AND the personal-org hook ran for the magic sign-up.
    const [magicUser] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, "magic@example.com"));
    expect(magicUser).toBeDefined();
    if (!magicUser) return;
    const memberships = await db
      .select()
      .from(schema.member)
      .where(eq(schema.member.userId, magicUser.id));
    expect(memberships).toHaveLength(1);
    expect(memberships[0]?.role).toBe("owner");
  });

  it("invitation to an email that already has an account is accepted by that existing user", async () => {
    // Existing user, present before the invitation is created.
    const existing = await auth.api.signUpEmail({
      body: { name: "Edsger Dijkstra", email: "edsger@example.com", password: "password-123" },
      returnHeaders: true,
    });
    const existingCookie = existing.headers.get("set-cookie") ?? "";

    const ownerSignIn = await auth.api.signInEmail({
      body: { email: "ada@example.com", password: "password-123" },
      returnHeaders: true,
    });
    const ownerCookie = ownerSignIn.headers.get("set-cookie") ?? "";
    const [orgRow] = await db
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.slug, "adas-workspace"));
    if (!orgRow) throw new Error("org missing");

    const invitation = await auth.api.createInvitation({
      body: { email: "edsger@example.com", role: "admin", organizationId: orgRow.id },
      headers: { cookie: ownerCookie },
    });
    if (!invitation) throw new Error("invitation missing");

    await auth.api.acceptInvitation({
      body: { invitationId: invitation.id },
      headers: { cookie: existingCookie },
    });

    const memberships = await db
      .select({ orgId: schema.member.organizationId, role: schema.member.role })
      .from(schema.member)
      .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
      .where(eq(schema.user.email, "edsger@example.com"));
    expect(memberships.some((m) => m.orgId === orgRow.id && m.role === "admin")).toBe(true);
  });
});
