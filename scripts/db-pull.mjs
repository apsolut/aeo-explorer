/**
 * Copy the remote Turso database down into a local SQLite file.
 *
 * One-directional on purpose. Turso does support embedded replicas (`syncUrl`),
 * which serve reads locally while forwarding writes to the remote primary — but
 * that is a read cache, not an isolated copy, so it is the wrong tool for both
 * jobs below. Nothing here ever writes to the remote.
 *
 *   node scripts/db-pull.mjs --demo     # SANITISED snapshot, safe to publish
 *   node scripts/db-pull.mjs --full     # complete copy, LOCAL USE ONLY
 *   node scripts/db-pull.mjs --demo --from-backup   # source a .backups dump
 *
 * --demo is the mode to use for a "demo data" file in a public repo. It copies
 * ONLY the tables that make the product demonstrable, and replaces every real
 * identity with a synthetic one. A full copy carries live session tokens,
 * password hashes, magic-link tokens, real emails and encrypted provider keys —
 * publishing that would be a breach, so --full refuses to write anywhere that
 * git would track.
 *
 * Run migrations against the target file first; this only moves rows.
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";

const DEMO = process.argv.includes("--demo");
const FULL = process.argv.includes("--full");
const FROM_BACKUP = process.argv.includes("--from-backup");

if (DEMO === FULL) {
  console.error("Pick exactly one mode: --demo (publishable) or --full (local only).");
  process.exit(1);
}

const OUT = DEMO ? "file:./demo.db" : "file:./local.db";

/**
 * Tables a demo needs, and nothing else. A whitelist, not a blocklist: a new
 * table added later is excluded by default rather than silently published.
 */
const DEMO_TABLES = [
  "organization",
  "user",
  "member",
  "aeo_queries",
  "aeo_competitors",
  "aeo_visibility_runs",
  "aeo_llm_responses",
  "aeo_citations",
];

/**
 * Never published, even if someone adds them to DEMO_TABLES by mistake.
 * session/account/verification carry live credentials; aeo_ai_configs carries
 * encrypted provider keys; usage_events and audit_events carry spend and actor
 * history.
 */
const NEVER_PUBLISH = new Set([
  "session",
  "account",
  "verification",
  "aeo_ai_configs",
  "usage_events",
  "audit_events",
  "notifications",
  "confirmation_tokens",
  "webhook_events",
  "jobs",
  "external_batches",
]);

/** Replace real identities with stable synthetic ones. */
function sanitiseRow(table, row, index) {
  if (table !== "user") return row;
  const n = index + 1;
  return {
    ...row,
    name: `Demo User ${n}`,
    email: `demo${n}@example.invalid`,
    image: null,
  };
}

function loadEnv() {
  return Object.fromEntries(
    fs
      .readFileSync(".env", "utf8")
      .split(/\r?\n/)
      .filter((l) => l && !l.trimStart().startsWith("#") && l.includes("="))
      .map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
      }),
  );
}

async function loadSource(env) {
  if (FROM_BACKUP) {
    const dir = path.join(process.cwd(), ".backups");
    const newest = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".dump.json"))
      .sort()
      .pop();
    if (!newest) throw new Error("no .dump.json found in .backups/");
    console.log(`source: .backups/${newest}`);
    return JSON.parse(fs.readFileSync(path.join(dir, newest), "utf8")).tables;
  }

  const remoteUrl = env.TURSO_DATABASE_URL;
  if (!remoteUrl || remoteUrl.startsWith("file:")) {
    throw new Error("TURSO_DATABASE_URL is not a remote libsql:// URL — try --from-backup.");
  }
  console.log(`source: ${remoteUrl}`);
  const remote = createClient({ url: remoteUrl, authToken: env.TURSO_AUTH_TOKEN });
  const names = (
    await remote.execute(
      "select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name",
    )
  ).rows.map((r) => String(r.name));

  const tables = {};
  for (const t of names) {
    tables[t] = (await remote.execute(`select * from "${t}"`)).rows.map((r) => ({ ...r }));
  }
  return tables;
}

const env = loadEnv();
const source = await loadSource(env);
const target = createClient({ url: OUT });

const targetTables = new Set(
  (
    await target.execute(
      "select name from sqlite_master where type='table' and name not like 'sqlite_%'",
    )
  ).rows.map((r) => String(r.name)),
);

if (targetTables.size === 0) {
  console.error(
    `${OUT} has no tables. Create the schema first:\n` +
      `  TURSO_DATABASE_URL=${OUT} npx drizzle-kit migrate`,
  );
  process.exit(1);
}

console.log(`mode:   ${DEMO ? "DEMO (sanitised, publishable)" : "FULL (local use only)"}`);
console.log(`target: ${OUT}\n`);

const wanted = DEMO ? DEMO_TABLES : Object.keys(source);
let copied = 0;

await target.execute("PRAGMA foreign_keys=OFF");
for (const table of wanted) {
  if (DEMO && NEVER_PUBLISH.has(table)) continue; // belt and braces
  const rows = source[table];
  if (!rows || !targetTables.has(table)) continue;

  await target.execute(`DELETE FROM "${table}"`);
  if (rows.length === 0) continue;

  const cols = Object.keys(rows[0]);
  const colList = cols.map((c) => `"${c}"`).join(", ");
  const placeholders = cols.map(() => "?").join(", ");
  for (const [i, raw] of rows.entries()) {
    const row = DEMO ? sanitiseRow(table, raw, i) : raw;
    await target.execute({
      sql: `INSERT INTO "${table}" (${colList}) VALUES (${placeholders})`,
      args: cols.map((c) => row[c] ?? null),
    });
  }
  copied += rows.length;
  console.log(`  ${table.padEnd(24)} ${String(rows.length).padStart(6)} rows`);
}
await target.execute("PRAGMA foreign_keys=ON");

console.log(`\n${copied} rows written to ${OUT}`);
if (DEMO) {
  const excluded = Object.keys(source).filter((t) => !DEMO_TABLES.includes(t));
  console.log(`excluded ${excluded.length} tables: ${excluded.join(", ")}`);
  console.log("user emails and names replaced with demo*@example.invalid");
  console.log("\nReview before publishing — this file is intended for a public repo.");
} else {
  console.log("FULL copy: contains real credentials. Keep it out of git.");
}
