import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { type Db, db } from "@/lib/db/client";
import type { NotificationType } from "@/lib/db/schema";
import * as schema from "@/lib/db/schema";
import type { AppContext } from "@/lib/tenancy";

/**
 * Notification reads/writes are control-plane-adjacent (like members.ts /
 * audit.ts): they query the raw `db` directly rather than getOrgDb, but ALWAYS
 * scope by BOTH ctx.org.id AND ctx.member.id — a member only ever sees or
 * touches their own notifications in the active org (golden rules 2 + 10). The
 * db handle is injectable for tests.
 */

export interface NotificationRow {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  href: string | null;
  readAt: Date | null;
  createdAt: Date;
}

/** Dates as ISO strings so the row crosses the RSC → client boundary cleanly. */
export interface SerializedNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
}

export function serializeNotification(n: NotificationRow): SerializedNotification {
  return {
    ...n,
    readAt: n.readAt ? n.readAt.toISOString() : null,
    createdAt: n.createdAt.toISOString(),
  };
}

const cols = {
  id: schema.notifications.id,
  type: schema.notifications.type,
  title: schema.notifications.title,
  body: schema.notifications.body,
  href: schema.notifications.href,
  readAt: schema.notifications.readAt,
  createdAt: schema.notifications.createdAt,
};

function mine(ctx: AppContext) {
  return and(
    eq(schema.notifications.orgId, ctx.org.id),
    eq(schema.notifications.recipientMemberId, ctx.member.id),
  );
}

/**
 * Read queries PROPAGATE failures (no catch-to-empty): callers must decide how
 * to render an error, so a database outage is never mistaken for an empty
 * inbox (F40).
 */
export async function listNotifications(
  ctx: AppContext,
  limit = 20,
  database: Db = db,
): Promise<NotificationRow[]> {
  return database
    .select(cols)
    .from(schema.notifications)
    .where(mine(ctx))
    .orderBy(desc(schema.notifications.createdAt), desc(schema.notifications.id))
    .limit(limit);
}

export async function countUnread(ctx: AppContext, database: Db = db): Promise<number> {
  const [row] = await database
    .select({ count: sql<number>`count(*)` })
    .from(schema.notifications)
    .where(and(mine(ctx), isNull(schema.notifications.readAt)));
  return row?.count ?? 0;
}

/** Mark one as read; a foreign id matches no rows (silent no-op, rule 10). */
export async function markRead(ctx: AppContext, id: string, database: Db = db): Promise<void> {
  await database
    .update(schema.notifications)
    .set({ readAt: new Date() })
    .where(and(eq(schema.notifications.id, id), mine(ctx), isNull(schema.notifications.readAt)));
}

export async function markAllRead(ctx: AppContext, database: Db = db): Promise<void> {
  await database
    .update(schema.notifications)
    .set({ readAt: new Date() })
    .where(and(mine(ctx), isNull(schema.notifications.readAt)));
}
