import "server-only";

import { and, asc, desc, eq, sql } from "drizzle-orm";
import { chatMessages, chatThreads } from "@/lib/db/schema";
import type { AppContext } from "@/lib/tenancy";
import { getOrgDb } from "@/lib/tenancy";

function ownedThread(ctx: AppContext) {
  return and(eq(chatThreads.orgId, ctx.org.id), eq(chatThreads.memberId, ctx.member.id));
}

/** Thread count for this member — feeds the dashboard getting-started checklist. */
export async function countThreads(ctx: AppContext): Promise<number> {
  try {
    const [row] = await getOrgDb(ctx)
      .select({ count: sql<number>`count(*)` })
      .from(chatThreads)
      .where(ownedThread(ctx));
    return row?.count ?? 0;
  } catch {
    return 0;
  }
}

export async function listThreads(ctx: AppContext) {
  try {
    return await getOrgDb(ctx)
      .select()
      .from(chatThreads)
      .where(ownedThread(ctx))
      .orderBy(desc(chatThreads.updatedAt))
      .limit(50);
  } catch {
    return [];
  }
}

/** Cross-org or other-member thread ids resolve to null → 404 at the page (never 403). */
export async function getThread(ctx: AppContext, threadId: string) {
  try {
    const rows = await getOrgDb(ctx)
      .select()
      .from(chatThreads)
      .where(and(eq(chatThreads.id, threadId), ownedThread(ctx)))
      .limit(1);
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function listMessages(ctx: AppContext, threadId: string) {
  try {
    const thread = await getThread(ctx, threadId);
    if (!thread) return [];
    return await getOrgDb(ctx)
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.threadId, threadId), eq(chatMessages.orgId, ctx.org.id)))
      .orderBy(asc(chatMessages.createdAt));
  } catch {
    return [];
  }
}
