import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Executable guard for golden rule 2 (C§4.2 — constraints ship as checks, not
 * prose). getOrgDb() is a no-op passthrough in v1, so the per-query
 * `eq(table.orgId, ctx.org.id)` filter is the SOLE tenant boundary. This is a
 * COARSE guard: any features/<f>/{queries,persistence}.ts that runs a query must
 * reference ctx.org.id. It catches a query file that forgot org scoping
 * entirely; the per-query isolation tests (example-notes/chat) prove each
 * individual query is scoped.
 */
const FEATURES_DIR = path.resolve("src/features");

function featureQueryFiles(): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(FEATURES_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const name of ["queries.ts", "persistence.ts"]) {
      const p = path.join(FEATURES_DIR, entry.name, name);
      if (existsSync(p)) out.push(p);
    }
  }
  return out;
}

describe("feature query org-scoping guard (heuristic, golden rule 2)", () => {
  const files = featureQueryFiles();

  it("discovers the feature query/persistence files", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const rel = path.relative(process.cwd(), file).replaceAll("\\", "/");
    it(`${rel} filters its queries by ctx.org.id`, () => {
      const src = readFileSync(file, "utf8");
      const runsQuery = /\.(from|update|delete|insert)\(/.test(src);
      if (!runsQuery) return; // a file with no db queries has nothing to scope
      expect(
        src.includes("ctx.org.id"),
        `${rel} runs a query but never references ctx.org.id — getOrgDb adds no scoping, so the org filter is mandatory (golden rule 2)`,
      ).toBe(true);
    });
  }
});
