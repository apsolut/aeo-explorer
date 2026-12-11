/**
 * Re-detect brand mentions across already-stored answers.
 *
 * Detection happens at write time, so a competitor added today produces no
 * citations for yesterday's runs — the brand simply looks absent. That is
 * wrong: the answers are on disk and they either named the brand or they
 * didn't. This re-reads `aeo_llm_responses.response_text` and inserts the
 * citations that were missed.
 *
 *   npx tsx scripts/backfill-citations.ts            # report only
 *   npx tsx scripts/backfill-citations.ts --apply
 *
 * Imports the real matcher from lib/detect rather than reimplementing it — a
 * second copy would drift and quietly disagree with the live pipeline.
 */

import fs from "node:fs";
import { createClient } from "@libsql/client";

import { detectMentionedEntities } from "../src/features/aeo/lib/detect";
import { pickCitationUrl } from "../src/features/aeo/lib/citation-urls";
import { contextSnippet, entityTermsOf } from "../src/features/aeo/lib/mention-context";

// tsx emits CJS, which has no top-level await — keep the work inside main().
async function main() {
  const APPLY = process.argv.includes("--apply");

  const env = Object.fromEntries(
    fs
      .readFileSync(".env", "utf8")
      .split(/\r?\n/)
      .filter((l) => l && !l.trimStart().startsWith("#") && l.includes("="))
      .map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
      }),
  ) as Record<string, string>;

  const url = env.TURSO_DATABASE_URL;
  if (!url) throw new Error("TURSO_DATABASE_URL missing from .env");
  const db = createClient({ url, authToken: env.TURSO_AUTH_TOKEN });

  function id(): string {
    const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
    let out = "";
    for (let i = 0; i < 24; i++) out += abc[Math.floor(Math.random() * abc.length)];
    return out;
  }

  const comps = (
    await db.execute(
      "select entity_id, name, aliases, website, is_owned, match_case_sensitive from aeo_competitors",
    )
  ).rows.map((r) => ({
    entityId: String(r.entity_id),
    name: String(r.name),
    aliases: JSON.parse(String(r.aliases || "[]")) as string[],
    website: (r.website as string | null) ?? null,
    isOwned: !!r.is_owned,
    matchCaseSensitive: !!r.match_case_sensitive,
  }));

  const responses = (
    await db.execute(
      "select r.id, r.org_id, r.run_id, r.model, r.response_text, v.query_id from aeo_llm_responses r left join aeo_visibility_runs v on v.id = r.run_id",
    )
  ).rows;

  // Existing (run, model, entity) triples, so a re-run never duplicates a row.
  const existing = new Set(
    (await db.execute("select run_id, model, entity_id from aeo_citations")).rows.map(
      (r) => `${r.run_id}|${r.model}|${r.entity_id}`,
    ),
  );

  const toInsert: Array<Record<string, unknown>> = [];
  const perEntity: Record<string, number> = {};

  for (const r of responses) {
    const text = String(r.response_text ?? "");
    if (!text) continue;
    const detected = await detectMentionedEntities(text, comps);
    for (const entityId of detected) {
      const key = `${r.run_id}|${r.model}|${entityId}`;
      if (existing.has(key)) continue;
      existing.add(key);
      const comp = comps.find((c) => c.entityId === entityId);
      if (!comp) continue;
      perEntity[entityId] = (perEntity[entityId] ?? 0) + 1;
      toInsert.push({
        id: id(),
        org_id: r.org_id,
        run_id: r.run_id,
        query_id: r.query_id ?? null,
        model: r.model,
        entity_id: entityId,
        is_owned: comp.isOwned ? 1 : 0,
        citation_url: pickCitationUrl(text, comp),
        // Context window around the mention, matching the live pipeline — the
        // whole answer stays in aeo_llm_responses.response_text.
        snippet: contextSnippet(text, entityTermsOf([comp])),
        created_at: Math.floor(Date.now() / 1000),
      });
    }
  }

  console.log(`${responses.length} stored answers re-checked against ${comps.length} tracked brands`);
  console.log(`${toInsert.length} citations were missing:\n`);
  for (const [entity, n] of Object.entries(perEntity).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${entity.padEnd(16)} +${n}`);
  }

  if (!APPLY) {
    console.log("\nReport only — re-run with --apply to insert.");
    return;
  }

  for (const row of toInsert) {
    const cols = Object.keys(row);
    await db.execute({
      sql: `insert into aeo_citations (${cols.join(", ")}) values (${cols.map(() => "?").join(", ")})`,
      args: cols.map((c) => row[c] as never),
    });
  }
  console.log(`\n${toInsert.length} citations inserted.`);

}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
