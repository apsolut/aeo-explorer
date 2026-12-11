import type { UIMessage } from "ai";
import { and, eq } from "drizzle-orm";
import { chatMessages, chatThreads } from "@/lib/db/schema";
import type { AppContext, OrgDb } from "@/lib/tenancy";

/** First text part of a UIMessage — used for thread titles + persistence. */
export function messageText(message: UIMessage): string {
  return message.parts
    .filter((p): p is Extract<typeof p, { type: "text" }> => p.type === "text")
    .map((p) => p.text)
    .join(" ")
    .trim();
}

export async function createThread(db: OrgDb, ctx: AppContext, title: string): Promise<string> {
  const [thread] = await db
    .insert(chatThreads)
    .values({
      orgId: ctx.org.id,
      memberId: ctx.member.id,
      title: title.slice(0, 80) || "New chat",
    })
    .returning({ id: chatThreads.id });
  if (!thread) throw new Error("Thread insert failed");
  return thread.id;
}

/** Rename a thread (org-scoped: a cross-org id simply matches no rows). */
export async function renameThread(
  db: OrgDb,
  ctx: AppContext,
  threadId: string,
  title: string,
): Promise<void> {
  await db
    .update(chatThreads)
    .set({ title: title.slice(0, 80) || "New chat", updatedAt: new Date() })
    .where(
      and(
        eq(chatThreads.id, threadId),
        eq(chatThreads.orgId, ctx.org.id),
        eq(chatThreads.memberId, ctx.member.id),
      ),
    );
}

/** Normalize then persist a thread's tags (deduped, trimmed, capped). */
export async function setThreadTags(
  db: OrgDb,
  ctx: AppContext,
  threadId: string,
  tags: string[],
): Promise<void> {
  const clean = [...new Set(tags.map((t) => t.trim().slice(0, 24)).filter(Boolean))].slice(0, 8);
  await db
    .update(chatThreads)
    .set({ tags: clean })
    .where(
      and(
        eq(chatThreads.id, threadId),
        eq(chatThreads.orgId, ctx.org.id),
        eq(chatThreads.memberId, ctx.member.id),
      ),
    );
}

/** Delete a thread and its messages, owner-scoped (messages first, no FK cascade). */
export async function deleteThread(db: OrgDb, ctx: AppContext, threadId: string): Promise<void> {
  const owned = and(
    eq(chatThreads.id, threadId),
    eq(chatThreads.orgId, ctx.org.id),
    eq(chatThreads.memberId, ctx.member.id),
  );
  const [row] = await db.select({ id: chatThreads.id }).from(chatThreads).where(owned).limit(1);
  if (!row) return;
  await db
    .delete(chatMessages)
    .where(and(eq(chatMessages.threadId, threadId), eq(chatMessages.orgId, ctx.org.id)));
  await db.delete(chatThreads).where(owned);
}

/**
 * Persist one exchange after the stream finishes. Idempotent on the user
 * message: a retry of the same UIMessage id (e.g. network replay) updates
 * instead of duplicating.
 */
export async function saveTurn(
  db: OrgDb,
  args: {
    ctx: AppContext;
    threadId: string;
    userMessage: UIMessage;
    assistantMessage: UIMessage;
    model: string;
    promptVersion: string;
    tokensIn: number;
    tokensOut: number;
  },
): Promise<void> {
  const { ctx, threadId } = args;
  const existing = await db
    .select({ id: chatMessages.id })
    .from(chatMessages)
    .where(and(eq(chatMessages.id, args.userMessage.id), eq(chatMessages.orgId, ctx.org.id)))
    .limit(1);
  if (existing.length === 0) {
    await db.insert(chatMessages).values({
      id: args.userMessage.id,
      orgId: ctx.org.id,
      threadId,
      role: "user",
      parts: args.userMessage.parts as unknown[],
    });
  }
  // Idempotent on the assistant message too (symmetry with the user insert): a
  // re-fire of onFinish for the same response id must not duplicate or PK-conflict.
  const existingAssistant = await db
    .select({ id: chatMessages.id })
    .from(chatMessages)
    .where(and(eq(chatMessages.id, args.assistantMessage.id), eq(chatMessages.orgId, ctx.org.id)))
    .limit(1);
  if (existingAssistant.length === 0) {
    await db.insert(chatMessages).values({
      id: args.assistantMessage.id,
      orgId: ctx.org.id,
      threadId,
      role: "assistant",
      parts: args.assistantMessage.parts as unknown[],
      model: args.model, // rule 12
      promptVersion: args.promptVersion, // rule 12
      tokensIn: args.tokensIn,
      tokensOut: args.tokensOut,
    });
  }
  await db
    .update(chatThreads)
    .set({ updatedAt: new Date() })
    .where(and(eq(chatThreads.id, threadId), eq(chatThreads.orgId, ctx.org.id)));
}
