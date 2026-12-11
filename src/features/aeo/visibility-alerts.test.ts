// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";

const { sendTemplateEmail } = vi.hoisted(() => ({ sendTemplateEmail: vi.fn(async () => {}) }));
vi.mock("@/lib/email/send", () => ({ sendTemplateEmail }));

import { maybeNotifyVisibilityDrop, shouldAlertVisibilityDrop } from "./visibility-alerts";

describe("shouldAlertVisibilityDrop (trigger rule)", () => {
  it("never alerts without a previous run (first measurement is a baseline)", () => {
    expect(shouldAlertVisibilityDrop(null, 0)).toBe(false);
    expect(shouldAlertVisibilityDrop(undefined, 10)).toBe(false);
  });

  it("alerts when visibility crosses below 50%", () => {
    expect(shouldAlertVisibilityDrop(55, 45)).toBe(true);
    expect(shouldAlertVisibilityDrop(50, 49)).toBe(true);
  });

  it("alerts on a 20+ point drop even without crossing 50%", () => {
    expect(shouldAlertVisibilityDrop(90, 68)).toBe(true); // 22pt drop, stays above 50
    expect(shouldAlertVisibilityDrop(45, 20)).toBe(true); // 25pt drop below 50
  });

  it("stays quiet on small dips, flat runs, and improvements", () => {
    expect(shouldAlertVisibilityDrop(60, 55)).toBe(false); // 5pt dip, no crossing
    expect(shouldAlertVisibilityDrop(40, 35)).toBe(false); // below 50 both times, small dip
    expect(shouldAlertVisibilityDrop(40, 40)).toBe(false);
    expect(shouldAlertVisibilityDrop(30, 80)).toBe(false);
  });
});

describe("maybeNotifyVisibilityDrop (bell + email, idempotent per run)", () => {
  const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-visalerts-"));
  const client = createClient({
    url: `file:${path.join(tempDir, "va.db").replaceAll("\\", "/")}`,
  });
  const db = drizzle({ client, schema, casing: "snake_case" });

  const ORG = "org_visalert";

  beforeAll(async () => {
    await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
    await db.insert(schema.user).values({ id: "u_va", name: "Owner", email: "owner@example.com" });
    await db
      .insert(schema.organization)
      .values({ id: ORG, name: "VisAlert Co", slug: "visalert-co" });
    await db.insert(schema.member).values({
      id: "m_va",
      organizationId: ORG,
      userId: "u_va",
      role: "owner",
      createdAt: new Date(),
    });
  });
  afterAll(() => {
    client.close();
    try {
      rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      // harmless on Windows
    }
  });
  beforeEach(() => {
    sendTemplateEmail.mockClear();
  });

  const notifRows = () =>
    db.select().from(schema.notifications).where(eq(schema.notifications.orgId, ORG));

  it("qualifying drop emits ONE owner bell notification + one email", async () => {
    const fired = await maybeNotifyVisibilityDrop(db as never, {
      orgId: ORG,
      queryId: "q1",
      prompt: "What is the best project management software?",
      runId: "run_1",
      currentVisibility: 20,
      previousVisibility: 60,
    });
    expect(fired).toBe(true);

    const rows = await notifRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.type).toBe("aeo.visibility_dropped");
    expect(rows[0]?.recipientMemberId).toBe("m_va");
    expect(rows[0]?.title).toContain("20%");
    expect(rows[0]?.href).toBe("/monitor/q1?alert=run_1");

    expect(sendTemplateEmail).toHaveBeenCalledTimes(1);
    expect(sendTemplateEmail).toHaveBeenCalledWith(
      "owner@example.com",
      "visibility-dropped",
      expect.objectContaining({ currentVisibility: 20, previousVisibility: 60 }),
    );
  });

  it("is idempotent per run — a retried job cannot double-alert", async () => {
    const firedAgain = await maybeNotifyVisibilityDrop(db as never, {
      orgId: ORG,
      queryId: "q1",
      prompt: "What is the best project management software?",
      runId: "run_1",
      currentVisibility: 20,
      previousVisibility: 60,
    });
    expect(firedAgain).toBe(false);
    expect(await notifRows()).toHaveLength(1);
    expect(sendTemplateEmail).not.toHaveBeenCalled();
  });

  it("a non-qualifying change emits nothing", async () => {
    const fired = await maybeNotifyVisibilityDrop(db as never, {
      orgId: ORG,
      queryId: "q1",
      prompt: "What is the best project management software?",
      runId: "run_2",
      currentVisibility: 55,
      previousVisibility: 60,
    });
    expect(fired).toBe(false);
    expect(await notifRows()).toHaveLength(1); // only the earlier alert
    expect(sendTemplateEmail).not.toHaveBeenCalled();
  });
});
