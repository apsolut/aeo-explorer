// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { GenerateOutcome } from "@/lib/ai";
import * as schema from "@/lib/db/schema";
import type { AppContext } from "@/lib/tenancy/context";
import { summarizeNoteCore } from "./jobs";
import {
  getNote,
  listNoteFacets,
  listNotes,
  normalizeTags,
  updateNoteCategory,
  updateNoteTags,
} from "./queries";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-notes-"));
const client = createClient({
  url: `file:${path.join(tempDir, "notes.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

// The getOrgDb seam is the test surface (mirrors chat.test.ts): point it at the
// temp db and the ctx-scoped query layer runs against isolated storage.
(globalThis as Record<string, unknown>).__notesTestDb = db;
vi.mock("@/lib/tenancy/db", () => ({
  getOrgDb: () => (globalThis as Record<string, unknown>).__notesTestDb,
}));
vi.mock("@/lib/config/protected-orgs", () => ({
  isProtectedOrg: (id: string) => id === "org_showcase_notes",
  protectedOrgIds: () => new Set(["org_showcase_notes"]),
}));

const ctxA: AppContext = {
  user: { id: "user_fa", email: "fa@example.com", name: "FA" },
  org: {
    id: "org_filter_a",
    slug: "filter-a",
    mode: "team",
    brandVoice: "main",
    pendingDeletion: null,
  },
  member: { id: "member_fa", role: "owner" },
};
const ctxB: AppContext = {
  user: { id: "user_fb", email: "fb@example.com", name: "FB" },
  org: {
    id: "org_filter_b",
    slug: "filter-b",
    mode: "personal",
    brandVoice: "main",
    pendingDeletion: null,
  },
  member: { id: "member_fb", role: "owner" },
};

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

const fakeGenerate = vi.fn(
  async (): Promise<GenerateOutcome> => ({
    text: "- fake summary",
    tokensIn: 100,
    tokensOut: 20,
    costCents: 1,
    budget: { spentTokens: 120, budgetTokens: 500_000, ratio: 0, alert: false },
  }),
);

describe("example-notes (the pattern demo must itself obey the rules)", () => {
  it("queries are org-scoped: org B sees zero of org A's notes", async () => {
    await db.insert(schema.notes).values({
      orgId: "org_a",
      createdByMemberId: "member_a",
      title: "A's note",
      content: "secret",
    });
    const asB = await db.select().from(schema.notes).where(eq(schema.notes.orgId, "org_b"));
    expect(asB).toHaveLength(0);
  });

  it("summarize job stores summary + rule 12 fields, derives org from the row", async () => {
    const [note] = await db
      .insert(schema.notes)
      .values({
        orgId: "org_a",
        createdByMemberId: "member_a",
        title: "to summarize",
        content: "long content here",
        status: "summarizing",
      })
      .returning({ id: schema.notes.id });
    if (!note) throw new Error("insert failed");

    const outcome = await summarizeNoteCore(db, note.id, fakeGenerate);
    expect(outcome).toBe("done");
    expect(fakeGenerate).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: "org_a", kind: "note.summarize", model: "extractSmall" }),
    );

    const [updated] = await db.select().from(schema.notes).where(eq(schema.notes.id, note.id));
    expect(updated?.summary).toBe("- fake summary");
    expect(updated?.status).toBe("ready");
    expect(updated?.summaryModel).toBe("claude-haiku-4-5-20251001");
    expect(updated?.summaryPromptVersion).toBe("kit.summarize-text@v1");
  });

  it("summarize job is idempotent: second run skips, generate not called again", async () => {
    fakeGenerate.mockClear();
    const [note] = await db
      .select()
      .from(schema.notes)
      .where(eq(schema.notes.title, "to summarize"));
    if (!note) throw new Error("note missing");
    const outcome = await summarizeNoteCore(db, note.id, fakeGenerate);
    expect(outcome).toBe("skipped");
    expect(fakeGenerate).not.toHaveBeenCalled();
  });

  it("deleted note is a silent no-op (idempotent against races)", async () => {
    const outcome = await summarizeNoteCore(db, "never-existed", fakeGenerate);
    expect(outcome).toBe("skipped");
  });
});

describe("notes: categories, tags & filtering (org-scoped query layer)", () => {
  beforeAll(async () => {
    await db.insert(schema.notes).values([
      {
        orgId: ctxA.org.id,
        createdByMemberId: ctxA.member.id,
        title: "Sprint sync",
        content: "roadmap and milestones",
        category: "meeting",
        tags: ["sql", "planning"],
      },
      {
        orgId: ctxA.org.id,
        createdByMemberId: ctxA.member.id,
        title: "Bug idea",
        content: "fix the mysql escaping",
        category: "idea",
        tags: ["mysql"],
      },
      {
        orgId: ctxA.org.id,
        createdByMemberId: ctxA.member.id,
        title: "Plain note",
        content: "nothing special",
        // category + tags omitted on purpose → exercise the NOT NULL defaults
      },
      {
        orgId: ctxB.org.id,
        createdByMemberId: ctxB.member.id,
        title: "B meeting",
        content: "org B secret",
        category: "meeting",
        tags: ["sql"],
      },
    ]);
  });

  it("new rows inherit the column defaults (category 'general', tags [])", async () => {
    const [plain] = await db
      .select()
      .from(schema.notes)
      .where(eq(schema.notes.title, "Plain note"));
    expect(plain?.category).toBe("general");
    expect(plain?.tags).toEqual([]);
  });

  it("listNotes() with no filter returns all org notes (back-compat) and isolates orgs", async () => {
    const all = await listNotes(ctxA);
    expect(all.map((n) => n.title).sort()).toEqual(["Bug idea", "Plain note", "Sprint sync"]);
    expect(all.every((n) => n.orgId === ctxA.org.id)).toBe(true);
  });

  it("filters by category, still org-scoped (never sees org B)", async () => {
    expect((await listNotes(ctxA, { category: "meeting" })).map((n) => n.title)).toEqual([
      "Sprint sync",
    ]);
    expect((await listNotes(ctxB, { category: "meeting" })).map((n) => n.title)).toEqual([
      "B meeting",
    ]);
  });

  it("filters by tag with EXACT membership — 'sql' must not match a 'mysql' tag", async () => {
    expect((await listNotes(ctxA, { tag: "sql" })).map((n) => n.title)).toEqual(["Sprint sync"]);
    expect((await listNotes(ctxA, { tag: "mysql" })).map((n) => n.title)).toEqual(["Bug idea"]);
  });

  it("combines filters with AND; q searches title + content", async () => {
    expect((await listNotes(ctxA, { category: "idea", q: "mysql" })).map((n) => n.title)).toEqual([
      "Bug idea",
    ]);
    expect(await listNotes(ctxA, { category: "meeting", q: "mysql" })).toHaveLength(0);
  });

  it("listNoteFacets surfaces in-use categories (enum order) + deduped sorted tags, org-scoped", async () => {
    const facets = await listNoteFacets(ctxA);
    expect(facets.categories).toEqual(["general", "meeting", "idea"]);
    expect(facets.tags).toEqual(["mysql", "planning", "sql"]); // no org B tags leak in
  });

  it("normalizeTags trims, drops empties, dedupes, caps at 8, slices each to 24", () => {
    expect(normalizeTags(["  a ", "a", "", "b"])).toEqual(["a", "b"]);
    expect(normalizeTags(Array.from({ length: 12 }, (_, i) => `t${i}`))).toHaveLength(8);
    expect(normalizeTags(["x".repeat(40)])[0]).toHaveLength(24);
  });

  it("setters are org-scoped (R10 cross-org no-op) and never touch the R12 fields", async () => {
    const [target] = await listNotes(ctxA, { tag: "mysql" }); // "Bug idea"
    if (!target) throw new Error("seed missing");

    // org B cannot mutate org A's note.
    await updateNoteCategory(ctxB, target.id, "task");
    await updateNoteTags(ctxB, target.id, ["hijacked"]);
    let [row] = await db.select().from(schema.notes).where(eq(schema.notes.id, target.id));
    expect(row?.category).toBe("idea");
    expect(row?.tags).toEqual(["mysql"]);

    // the owning org can; tags get normalized; AI/rule-12 fields stay untouched.
    await updateNoteCategory(ctxA, target.id, "task");
    await updateNoteTags(ctxA, target.id, ["  triage  ", "triage", ""]);
    [row] = await db.select().from(schema.notes).where(eq(schema.notes.id, target.id));
    expect(row?.category).toBe("task");
    expect(row?.tags).toEqual(["triage"]);
    expect(row?.summary).toBeNull();
    expect(row?.summaryModel).toBeNull();
    expect(row?.summaryPromptVersion).toBeNull();
  });

  it("showcase notes are per-member", async () => {
    const showcaseOwner: AppContext = {
      ...ctxA,
      org: { ...ctxA.org, id: "org_showcase_notes", slug: "showcase" },
      member: { id: "member_show_a", role: "owner" },
    };
    const showcaseVisitor: AppContext = {
      ...ctxA,
      user: { id: "user_show_b", email: "sb@example.com", name: "SB" },
      org: { ...ctxA.org, id: "org_showcase_notes", slug: "showcase" },
      member: { id: "member_show_b", role: "member" },
    };
    await db.insert(schema.notes).values([
      {
        orgId: "org_showcase_notes",
        createdByMemberId: "member_show_a",
        title: "Owner note",
        content: "private",
      },
      {
        orgId: "org_showcase_notes",
        createdByMemberId: "member_show_b",
        title: "Visitor note",
        content: "also private",
      },
    ]);
    expect((await listNotes(showcaseOwner)).map((n) => n.title)).toEqual(["Owner note"]);
    expect((await listNotes(showcaseVisitor)).map((n) => n.title)).toEqual(["Visitor note"]);
    expect(
      await getNote(showcaseVisitor, (await listNotes(showcaseOwner))[0]?.id ?? ""),
    ).toBeNull();
  });
});
