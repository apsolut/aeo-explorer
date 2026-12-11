/**
 * Full logical backup of the Turso database.
 *
 * Writes two files to .backups/ (gitignored — the dump contains user emails and
 * encrypted provider keys, and this repo auto-commits):
 *   <stamp>.dump.json  every table as rows, for inspection or scripted restore
 *   <stamp>.dump.sql   INSERT statements, for `turso db shell < file`
 *
 * Usage:  node scripts/db-backup.mjs
 *
 * Reads TURSO_DATABASE_URL / TURSO_AUTH_TOKEN from .env. Read-only against the
 * source: it never writes to the database it is backing up.
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@libsql/client";

function loadEnv() {
  const raw = fs.readFileSync(".env", "utf8");
  return Object.fromEntries(
    raw
      .split(/\r?\n/)
      .filter((l) => l && !l.trimStart().startsWith("#") && l.includes("="))
      .map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
      }),
  );
}

/** SQLite literal for a JS value. */
function lit(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "bigint") return String(v);
  if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) {
    const bytes = Buffer.from(v instanceof ArrayBuffer ? new Uint8Array(v) : v);
    return `X'${bytes.toString("hex")}'`;
  }
  return `'${String(v).replaceAll("'", "''")}'`;
}

const env = loadEnv();
if (!env.TURSO_DATABASE_URL) {
  console.error("TURSO_DATABASE_URL missing from .env");
  process.exit(1);
}

const db = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = path.join(process.cwd(), ".backups");
fs.mkdirSync(outDir, { recursive: true });

const tables = (
  await db.execute(
    "select name from sqlite_master where type='table' and name not like 'sqlite_%' and name not like '_litestream%' order by name",
  )
).rows.map((r) => String(r.name));

const bundle = { source: env.TURSO_DATABASE_URL, exportedAt: new Date().toISOString(), tables: {} };
const sql = [
  "-- AEO Explorer logical backup",
  `-- source: ${env.TURSO_DATABASE_URL}`,
  `-- taken:  ${bundle.exportedAt}`,
  "PRAGMA foreign_keys=OFF;",
  "BEGIN TRANSACTION;",
];

let total = 0;
for (const table of tables) {
  const rows = (await db.execute(`select * from "${table}"`)).rows.map((r) => ({ ...r }));
  bundle.tables[table] = rows;
  total += rows.length;
  if (rows.length > 0) {
    const cols = Object.keys(rows[0]);
    const colList = cols.map((c) => `"${c}"`).join(", ");
    for (const row of rows) {
      sql.push(`INSERT INTO "${table}" (${colList}) VALUES (${cols.map((c) => lit(row[c])).join(", ")});`);
    }
  }
  console.log(`  ${table.padEnd(28)} ${String(rows.length).padStart(6)} rows`);
}

sql.push("COMMIT;", "PRAGMA foreign_keys=ON;");

const jsonPath = path.join(outDir, `${stamp}.dump.json`);
const sqlPath = path.join(outDir, `${stamp}.dump.sql`);
fs.writeFileSync(jsonPath, JSON.stringify(bundle, null, 2), "utf8");
fs.writeFileSync(sqlPath, `${sql.join("\n")}\n`, "utf8");

console.log(`\n${tables.length} tables, ${total} rows`);
console.log(`  ${jsonPath}`);
console.log(`  ${sqlPath}`);
