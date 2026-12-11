import { createId } from "@paralleldrive/cuid2";
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * In-app notifications (kit infrastructure). Org-scoped + per recipient MEMBER
 * (member, not user — matches audit.actorMemberId and the kit convention): a
 * user in two orgs has two independent inboxes. The closed type union is the
 * single source of truth for what can be emitted.
 */
export const NOTIFICATION_TYPES = [
  "member.role_changed",
  "note.summarized",
  "billing.payment_failed",
  "aeo.visibility_dropped",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const notifications = sqliteTable(
  "notifications",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text().notNull(),
    recipientMemberId: text().notNull(),
    type: text().$type<NotificationType>().notNull(),
    title: text().notNull(),
    body: text(),
    /**
     * Slug-LESS in-app path suffix (the part AFTER /app/{slug}), e.g.
     * "/settings/members" or "/notes/{id}"; null opens the inbox. The renderer
     * (notification-bell) prepends the CURRENT workspace slug, so a handle
     * rename never breaks stored links. Legacy full "/app/..." paths are still
     * rendered as-is for back-compat.
     */
    href: text(),
    /** null = unread. */
    readAt: integer({ mode: "timestamp" }),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  // org_id first (rule 8); read_at before created_at so the unread count
  // (WHERE org_id=? AND recipient_member_id=? AND read_at IS NULL) is a covered
  // prefix scan, and the list orders by created_at within the same prefix.
  (t) => [
    index("notifications_recipient_idx").on(t.orgId, t.recipientMemberId, t.readAt, t.createdAt),
  ],
);

export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
