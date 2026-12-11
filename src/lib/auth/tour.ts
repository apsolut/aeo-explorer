import { eq } from "drizzle-orm";
import { type Db, db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

/**
 * Welcome-tour completion, stored per user (user.tour_completed_at, migration 0026).
 * Lives in lib/ next to the onboarding gate because it writes the user row.
 */
export async function getTourDone(userId: string, database: Db = db): Promise<boolean> {
  const rows = await database
    .select({ at: schema.user.tourCompletedAt })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  return Boolean(rows[0]?.at);
}

export async function setTourDone(userId: string, done: boolean, database: Db = db): Promise<void> {
  await database
    .update(schema.user)
    .set({ tourCompletedAt: done ? new Date() : null })
    .where(eq(schema.user.id, userId));
}
