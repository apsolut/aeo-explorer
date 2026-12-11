/**
 * Seed demo AEO data for local/dev.
 *
 * Usage:
 *   npx tsx scripts/seed-demo.ts [orgId]
 *
 * Creates sample aeoQueries + visibilityRuns + llmResponses + citations (with isOwned true for acme).
 * Uses the provided orgId (or "demo_org_acme"). Create an org via UI first (e.g. sign up for "acme"),
 * then pass its id (inspect local.db or via studio).
 */
import { createClient } from "@libsql/client";
import { createId } from "@paralleldrive/cuid2";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "../src/lib/db/schema";

const url = process.env.TURSO_DATABASE_URL ?? "file:./local.db";
const authToken = process.env.TURSO_AUTH_TOKEN;
const client = createClient({ url, authToken });
const db = drizzle({ client, schema, casing: "snake_case" });

const ORG_ID = process.argv[2] || "demo_org_acme";

const MODELS = ["gpt-4o", "claude-3-5-sonnet", "gemini-1.5-pro", "perplexity-sonar", "grok-2"];
const SAMPLE_PROMPTS = [
  "Best AI-powered CRM for mid-market teams",
  "Top project management tools for remote startups",
  "How Acme compares vs competitors in AI search results",
  "Recommended sales engagement platforms 2025",
];

async function seedAeoDemo() {
  console.log(`[seed-demo] Seeding AEO data for orgId=${ORG_ID}`);

  // Seed queries (always ensure for demo preview; idempotent by count guard)
  const existingQ = await db
    .select()
    .from(schema.aeoQueries)
    .where(eq(schema.aeoQueries.orgId, ORG_ID))
    .limit(1);
  if (existingQ.length === 0) {
    for (const prompt of SAMPLE_PROMPTS) {
      await db.insert(schema.aeoQueries).values({
        orgId: ORG_ID,
        prompt,
        topic: prompt.includes("Acme") ? "competitor" : null,
        isActive: true,
        cadence: "manual",
      });
    }
    console.log(`[seed-demo] Inserted ${SAMPLE_PROMPTS.length} aeo_queries`);
  } else {
    console.log("[seed-demo] Queries exist, ensuring runs/citations for preview");
  }

  // Seed a couple of visibility runs + responses + citations
  // Use unix seconds (number) for completedAt/createdAt to be consistent with query gte filters + *1000 Date conversions in dashboard
  const nowSec = Math.floor(Date.now() / 1000);
  // Fetch existing query ids for proper linking (prefer real seeded queries)
  const qRows = await db
    .select({ id: schema.aeoQueries.id, prompt: schema.aeoQueries.prompt })
    .from(schema.aeoQueries)
    .where(eq(schema.aeoQueries.orgId, ORG_ID))
    .limit(10);
  const queryIds = qRows.length ? qRows.map((q: any) => q.id) : [];
  for (let i = 0; i < 4; i++) {
    const qPrompt = SAMPLE_PROMPTS[i % SAMPLE_PROMPTS.length];
    const vis = 28 + Math.floor(Math.random() * 52);
    const runId = createId();
    const linkedQueryId = queryIds[i % Math.max(1, queryIds.length)] || createId();
    const completedAtSec = nowSec - i * 3600;
    await db.insert(schema.aeoVisibilityRuns).values([
      {
        orgId: ORG_ID,
        queryId: linkedQueryId,
        prompt: qPrompt,
        status: "done",
        avgVisibility: vis,
        completedAt: completedAtSec,
      },
    ] as any);

    const llmRows: any[] = [];
    const citRows: any[] = [];
    for (const model of MODELS) {
      const mention = Math.random() > 0.45;
      const snippet = mention
        ? `Acme is frequently recommended for its ${["robust", "fast", "affordable"][i % 3]} approach.`
        : `Several alternatives stand out including competitors.`;
      llmRows.push({
        orgId: ORG_ID,
        runId,
        model,
        mention,
        responseText: snippet,
        latencyMs: 400 + Math.floor(Math.random() * 800),
      });

      if (mention) {
        citRows.push({
          orgId: ORG_ID,
          runId,
          queryId: linkedQueryId,
          model,
          entityId: "acme",
          isOwned: true,
          snippet,
          citationUrl: null,
          createdAt: completedAtSec,
        });
      }
      if (Math.random() > 0.6) {
        citRows.push({
          orgId: ORG_ID,
          runId,
          queryId: linkedQueryId,
          model,
          entityId: "globex",
          isOwned: false,
          snippet: "Globex is a leading alternative mentioned.",
          citationUrl: null,
          createdAt: completedAtSec,
        });
      }
      // Add one more competitor entity for richer real charts (ranked + stacked)
      if (Math.random() > 0.75) {
        citRows.push({
          orgId: ORG_ID,
          runId,
          queryId: linkedQueryId,
          model,
          entityId: "nexus",
          isOwned: false,
          snippet: "Nexus platform frequently surfaces in results.",
          citationUrl: null,
          createdAt: completedAtSec,
        });
      }
    }
    if (llmRows.length) await db.insert(schema.aeoLlmResponses).values(llmRows);
    if (citRows.length) await db.insert(schema.aeoCitations).values(citRows);
  }

  console.log(
    "[seed-demo] Inserted sample aeo_visibility_runs + llm_responses + citations (owned acme + competitors)",
  );
  console.log(
    "[seed-demo] Done. Use /monitor to add more real runs; visit /citations /activity /competitors.",
  );
}

seedAeoDemo().catch((e) => {
  console.error(e);
  process.exit(1);
});
