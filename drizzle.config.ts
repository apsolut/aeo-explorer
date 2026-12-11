import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// drizzle-kit runs as a child process that does NOT inherit bun's auto-loaded
// .env.local — load it explicitly so CLI and runtime always hit the SAME db.
// This file is build tooling executed outside the app (and transpiled CJS, so
// it can't await the t3-env module) — the direct process.env read below is the
// documented exception to golden rule 4; the values mirror env.ts exactly.
for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(?:"([^"]*)"|(.*))$/);
    if (match?.[1] && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2] ?? match[3] ?? "";
    }
  }
}

const dbUrl = process.env.TURSO_DATABASE_URL ?? "file:./local.db";
const isTurso = dbUrl.startsWith("libsql://") || dbUrl.startsWith("https://");

export default defineConfig({
  dialect: isTurso ? "turso" : "sqlite",
  schema: "./src/lib/db/schema/index.ts",
  out: "./src/lib/db/migrations",
  casing: "snake_case",
  dbCredentials: {
    url: dbUrl,
    ...(isTurso ? { authToken: process.env.TURSO_AUTH_TOKEN } : {}),
  },
});
