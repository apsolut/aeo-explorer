// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";

// The gate reads the session and calls next/navigation redirect — mock both so
// we can assert the redirect target. redirect() throws in production (it raises
// NEXT_REDIRECT); the mock throws a tagged error we can match.
const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("@/lib/auth/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import {
  markOnboardingComplete,
  redirectIfOnboarded,
  requireOnboarded,
} from "@/lib/auth/onboarding-gate";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-onboarding-"));
const client = createClient({
  url: `file:${path.join(tempDir, "ob.db").replaceAll("\\", "/")}`,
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

describe("onboarding gate", () => {
  beforeEach(() => {
    // Force non-E2E path so redirect gates are exercised (CI/E2E_DEV bypasses would
    // short-circuit requireOnboarded for !complete users, breaking these assertions).
    vi.stubEnv("CI", "false");
    vi.stubEnv("E2E_DEV", undefined as unknown as string);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("requireOnboarded sends a signed-in-but-not-onboarded user to /onboarding", async () => {
    getSession.mockResolvedValueOnce({ user: { onboardingComplete: false } });
    await expect(requireOnboarded("/app/foo")).rejects.toThrow("REDIRECT:/onboarding");
  });

  it("requireOnboarded passes an onboarded user through (returns the session)", async () => {
    const session = { user: { onboardingComplete: true, id: "u", email: "e", name: "n" } };
    getSession.mockResolvedValueOnce(session);
    await expect(requireOnboarded()).resolves.toBe(session);
  });

  it("requireOnboarded sends an unauthenticated user to sign-in carrying next", async () => {
    getSession.mockResolvedValueOnce(null);
    await expect(requireOnboarded("/app/x")).rejects.toThrow(
      "REDIRECT:/auth/sign-in?next=%2Fapp%2Fx",
    );
  });

  it("redirectIfOnboarded bounces an already-onboarded user to /app", async () => {
    getSession.mockResolvedValueOnce({ user: { onboardingComplete: true } });
    await expect(redirectIfOnboarded()).rejects.toThrow("REDIRECT:/app");
  });

  it("redirectIfOnboarded sends an unauthenticated user to sign-in?next=/onboarding", async () => {
    getSession.mockResolvedValueOnce(null);
    await expect(redirectIfOnboarded()).rejects.toThrow(
      "REDIRECT:/auth/sign-in?next=%2Fonboarding",
    );
  });

  // SEC-02 test: E2E bypass only via server signals (x-e2e-test or E2E_DEV) && !production
  it("requireOnboarded bypasses onboarding gate for E2E_DEV=1 (server-only, non-prod)", async () => {
    vi.stubEnv("E2E_DEV", "1");
    const session = { user: { onboardingComplete: false, id: "u", email: "e", name: "n" } };
    getSession.mockResolvedValueOnce(session);
    // headers() mock returns no x-e2e, but E2E_DEV suffices
    await expect(requireOnboarded("/app/e2e")).resolves.toBe(session);
  });

  it("requireOnboarded does NOT bypass in prod even with x-e2e-test/E2E_DEV (SEC-02)", async () => {
    const prev = process.env.NODE_ENV;
    (process.env as any).NODE_ENV = "production";
    vi.stubEnv("E2E_DEV", "1");
    // headers mock will be empty (no x), but even with would be && prod=false
    const session = { user: { onboardingComplete: false, id: "u2", email: "e2", name: "n2" } };
    getSession.mockResolvedValueOnce(session);
    await expect(requireOnboarded("/app/x")).rejects.toThrow("REDIRECT:/onboarding");
    (process.env as any).NODE_ENV = prev;
    vi.stubEnv("E2E_DEV", undefined as unknown as string);
  });

  // SEC-33: redirect after try (restructure verified); mocks ensure not swallowed
  it("requireOnboarded/redirectIfOnboarded perform redirect after auth try (SEC-33)", async () => {
    getSession.mockResolvedValueOnce(null);
    await expect(requireOnboarded("/foo")).rejects.toThrow("REDIRECT:/auth/sign-in?next=%2Ffoo");

    getSession.mockResolvedValueOnce({ user: { onboardingComplete: true } });
    await expect(redirectIfOnboarded()).rejects.toThrow("REDIRECT:/app");
  });
});

describe("markOnboardingComplete (the input:false writes the client API can't make)", () => {
  it("flips onboardingComplete=true", async () => {
    await db.insert(schema.user).values({ id: "u1", name: "U1", email: "u1@example.com" });
    await markOnboardingComplete("u1", { teamMode: false }, db);
    const [u] = await db.select().from(schema.user).where(eq(schema.user.id, "u1"));
    expect(u?.onboardingComplete).toBe(true);
  });

  it("flips org mode to team only when teamMode is true", async () => {
    await db.insert(schema.organization).values([
      { id: "o1", name: "Solo", slug: "solo-x", mode: "personal" },
      { id: "o2", name: "Team", slug: "team-x", mode: "personal" },
    ]);
    await db.insert(schema.user).values([
      { id: "u2", name: "U2", email: "u2@example.com" },
      { id: "u3", name: "U3", email: "u3@example.com" },
    ]);

    await markOnboardingComplete("u2", { teamMode: false, orgId: "o1" }, db);
    await markOnboardingComplete("u3", { teamMode: true, orgId: "o2" }, db);

    const [o1] = await db
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.id, "o1"));
    const [o2] = await db
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.id, "o2"));
    expect(o1?.mode).toBe("personal"); // teamMode false → mode untouched
    expect(o2?.mode).toBe("team");
  });
});
