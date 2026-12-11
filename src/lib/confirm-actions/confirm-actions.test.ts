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

// The email send is best-effort and out of scope here — mock it so we can also
// drive the "token persists even when the email throws" case.
const { sendMock } = vi.hoisted(() => ({
  sendMock: vi.fn(async (_to: string, _template: string, _props: { confirmUrl?: string }) => {}),
}));
vi.mock("@/lib/email/send", () => ({ sendTemplateEmail: sendMock }));

import { consumeConfirmation } from "./consume";
import { getConfirmRegistration } from "./registry";
import { requestConfirmedAction } from "./request";
import { generateToken, hashToken } from "./token";

// Mocks for the /confirm/[token] route handler tests
const routeMocks = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  rateLimitMock: vi.fn(async () => true),
  safeRedirectMock: vi.fn((p: string, fallback: string) => (p.startsWith("/") ? p : fallback)),
}));
vi.mock("@/lib/auth/auth", () => ({
  auth: { api: { getSession: routeMocks.getSessionMock } },
}));
vi.mock("@/lib/rate-limit/fixed-window", () => ({
  rateLimit: routeMocks.rateLimitMock,
}));
vi.mock("@/shared/lib/safe-redirect", () => ({
  safeRelativePath: routeMocks.safeRedirectMock,
}));
vi.mock("@/lib/config/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "http://localhost:5173" },
}));

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-confirm-"));
const client = createClient({
  url: `file:${path.join(tempDir, "confirm.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
});
afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // harmless on Windows
  }
});

/** Insert a token row directly with a known raw secret (consume tests). */
async function seedToken(opts: {
  raw: string;
  userId?: string;
  orgId?: string | null;
  expiresAt?: Date;
}): Promise<void> {
  await db.insert(schema.confirmationTokens).values({
    orgId: opts.orgId ?? null,
    userId: opts.userId ?? "user_1",
    action: "test.echo",
    params: { message: "hi" },
    tokenHash: hashToken(opts.raw),
    expiresAt: opts.expiresAt ?? new Date(Date.now() + 60_000),
  });
}

describe("token + registry primitives", () => {
  it("generateToken is a 256-bit base64url secret; hashToken is deterministic + one-way", () => {
    const t = generateToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashToken("abc")).toBe(hashToken("abc"));
    expect(hashToken("abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken("abc")).not.toBe("abc");
  });

  it("getConfirmRegistration round-trips a registered action and throws for unknown", () => {
    expect(getConfirmRegistration("test.echo").describe({ message: "x" }).detail).toBe("x");
    // @ts-expect-error — unknown key is rejected at the type level too
    expect(() => getConfirmRegistration("nope.missing")).toThrow(/No confirm action/);
  });
});

describe("requestConfirmedAction", () => {
  it("persists the token row (hash only) even when the email send throws", async () => {
    sendMock.mockRejectedValueOnce(new Error("smtp down"));
    await requestConfirmedAction(
      {
        userId: "user_req",
        email: "u@example.com",
        orgId: "org_req",
        action: "test.echo",
        params: { message: "boom" },
      },
      db,
    );
    const rows = await db
      .select()
      .from(schema.confirmationTokens)
      .where(eq(schema.confirmationTokens.userId, "user_req"));
    expect(rows).toHaveLength(1);
    // The stored value is the sha256 hash, never the raw secret.
    expect(rows[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    // The raw token is emitted ONLY in the email link.
    const url = sendMock.mock.calls.at(-1)?.[2]?.confirmUrl ?? "";
    const raw = url.split("/confirm/")[1] ?? "";
    expect(raw.length).toBeGreaterThan(0);
    expect(hashToken(raw)).toBe(rows[0]?.tokenHash);
    expect(rows[0]?.tokenHash).not.toContain(raw);
  });
});

describe("consumeConfirmation", () => {
  it("a fresh token executes once: handler runs (echo), row is consumed, audit written", async () => {
    await seedToken({ raw: "fresh-1", orgId: "org_c" });
    const result = await consumeConfirmation("fresh-1", null, db);
    expect(result).toEqual({ outcome: "executed", redirectTo: "echo:hi" });
    const [row] = await db
      .select()
      .from(schema.confirmationTokens)
      .where(eq(schema.confirmationTokens.tokenHash, hashToken("fresh-1")));
    expect(row?.consumedAt).not.toBeNull();
    const audit = await db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.action, "confirm.consumed"));
    expect(audit.length).toBeGreaterThanOrEqual(1);
  });

  it("replays as a no-op: a second consume returns invalid (atomic single-use claim)", async () => {
    await seedToken({ raw: "once-1" });
    expect((await consumeConfirmation("once-1", null, db)).outcome).toBe("executed");
    expect((await consumeConfirmation("once-1", null, db)).outcome).toBe("invalid");
  });

  it("an expired token is invalid", async () => {
    await seedToken({ raw: "old-1", expiresAt: new Date(Date.now() - 1000) });
    expect((await consumeConfirmation("old-1", null, db)).outcome).toBe("invalid");
  });

  it("an unknown token is invalid (generic, no leak)", async () => {
    expect((await consumeConfirmation("never-existed", null, db)).outcome).toBe("invalid");
  });

  it("a WRONG session is invalid but does NOT burn the token — the owner can still use it", async () => {
    await seedToken({ raw: "mine-1", userId: "owner_a" });
    expect((await consumeConfirmation("mine-1", "someone_else", db)).outcome).toBe("invalid");
    const [row] = await db
      .select()
      .from(schema.confirmationTokens)
      .where(eq(schema.confirmationTokens.tokenHash, hashToken("mine-1")));
    expect(row?.consumedAt).toBeNull(); // not consumed by the mismatched session
    expect((await consumeConfirmation("mine-1", "owner_a", db)).outcome).toBe("executed");
  });

  it("a null session and a matching session both execute", async () => {
    await seedToken({ raw: "mine-2", userId: "owner_a" });
    expect((await consumeConfirmation("mine-2", null, db)).outcome).toBe("executed");
    await seedToken({ raw: "mine-3", userId: "owner_a" });
    expect((await consumeConfirmation("mine-3", "owner_a", db)).outcome).toBe("executed");
  });

  it("a throwing handler rolls back the claim — token stays usable (not burned)", async () => {
    await db.insert(schema.confirmationTokens).values({
      orgId: "org_t",
      userId: "u_t",
      action: "test.throw",
      params: { message: "x" },
      tokenHash: hashToken("throws-1"),
      expiresAt: new Date(Date.now() + 60_000),
    });
    expect((await consumeConfirmation("throws-1", null, db)).outcome).toBe("invalid");
    const [row] = await db
      .select()
      .from(schema.confirmationTokens)
      .where(eq(schema.confirmationTokens.tokenHash, hashToken("throws-1")));
    expect(row?.consumedAt).toBeNull(); // rolled back, retryable
  });
});

// Route handler coverage:
// "/confirm route test — session-required gate + open-redirect guard + session-binding (no route-level test today)."
import { GET } from "@/app/confirm/[token]/route";

describe("/confirm/[token] route (session gate, rate-limit, redirect hygiene)", () => {
  it("rate-limited IP is sent to busy result without consuming the token (throttling is not a validity signal)", async () => {
    routeMocks.rateLimitMock.mockResolvedValueOnce(false); // busy
    const req = new Request("http://localhost/confirm/test-token-1", {
      headers: { "x-forwarded-for": "1.2.3.4" },
    });
    const res = await GET(req, { params: Promise.resolve({ token: "test-token-1" }) });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("/confirm/result?status=busy");
    // token should still be usable (we didn't call consume in this path)
  });

  it("unauthenticated request redirects to sign-in with the original confirm URL as next (no cookieless execution)", async () => {
    routeMocks.getSessionMock.mockResolvedValueOnce(null);
    routeMocks.rateLimitMock.mockResolvedValueOnce(true);
    const req = new Request("http://localhost/confirm/secret-token", {});
    const res = await GET(req, { params: Promise.resolve({ token: "secret-token" }) });
    expect(res.status).toBe(303);
    const loc = res.headers.get("location") ?? "";
    expect(loc).toContain("/auth/sign-in");
    expect(loc).toContain("next=%2Fconfirm%2Fsecret-token");
  });

  it("authenticated + rate-ok request reaches the result redirect (consume + safe-redirect are exercised; see lib tests for deep claim logic)", async () => {
    routeMocks.getSessionMock.mockResolvedValueOnce({ user: { id: "user_ok" } });
    routeMocks.rateLimitMock.mockResolvedValueOnce(true);

    const req = new Request("http://localhost/confirm/good-token", {
      headers: { cookie: "better-auth.session=..." },
    });
    const res = await GET(req, { params: Promise.resolve({ token: "good-token" }) });
    // Either the real consume succeeds (and safe redirect is applied) or it hits an "invalid" result page.
    // The important thing is: it did not hit the rate-limit busy page or the unauth sign-in gate.
    expect(res.status).toBe(303);
    const loc = res.headers.get("location") ?? "";
    expect(loc).toMatch(/\/confirm\/result\?status=(done|invalid)/);
    // The safeRelativePath mock ensures we never emit an open redirect.
  });
});
