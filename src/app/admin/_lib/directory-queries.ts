import "server-only";

import {
  and,
  type AnyColumn,
  count,
  desc,
  eq,
  inArray,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { adminAllowlist } from "@/lib/auth/admin";
import { protectedOrgIds } from "@/lib/config/protected-orgs";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { escapeLike } from "@/lib/jobs/runner";
import type { DirectoryOrg, DirectoryUser } from "./stats";
import {
  clampPage,
  DIRECTORY_PAGE_SIZE,
  pageCount,
  type UserFilter,
  type WorkspaceFilter,
} from "./list-params";

export interface DirectoryPage<T> {
  items: T[];
  /** Rows matching search + filter (not just this page). */
  total: number;
  /** Rows in the whole table, ignoring search + filter. */
  grandTotal: number;
  /** Requested page clamped to [1, totalPages]. */
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface DirectoryUserRow extends DirectoryUser {
  emailVerified: boolean;
  isPlatformAdmin: boolean;
}

function contains(column: SQL | AnyColumn, q: string): SQL {
  const pattern = "%" + escapeLike(q) + "%";
  return sql`${column} LIKE ${pattern} ESCAPE '\\'`;
}

/** Every workspace, newest first, with server-side search, filter and pagination. */
export async function listDirectoryWorkspaces(opts: {
  q?: string;
  filter?: WorkspaceFilter;
  page?: number;
  pageSize?: number;
}): Promise<DirectoryPage<DirectoryOrg>> {
  const pageSize = opts.pageSize ?? DIRECTORY_PAGE_SIZE;
  const filter = opts.filter ?? "all";
  const protectedIds = protectedOrgIds();
  const protectedList = [...protectedIds];

  const conditions: Array<SQL | undefined> = [];
  const q = opts.q?.trim();
  if (q) {
    conditions.push(
      or(
        contains(schema.organization.name, q),
        contains(schema.organization.slug, q),
        contains(schema.organization.id, q),
      ),
    );
  }
  if (filter === "protected") {
    conditions.push(
      protectedList.length > 0 ? inArray(schema.organization.id, protectedList) : sql`0 = 1`,
    );
  } else if (filter === "standard" && protectedList.length > 0) {
    conditions.push(notInArray(schema.organization.id, protectedList));
  }
  const memberCount = count(schema.member.id);
  const having =
    filter === "members"
      ? sql`count(${schema.member.id}) > 0`
      : filter === "empty"
        ? sql`count(${schema.member.id}) = 0`
        : undefined;
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const grouped = db
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .leftJoin(schema.member, eq(schema.member.organizationId, schema.organization.id))
    .where(where)
    .groupBy(schema.organization.id)
    .having(having)
    .as("matching_orgs");

  const [[totalRow], [grandRow]] = await Promise.all([
    db.select({ n: count() }).from(grouped),
    db.select({ n: count() }).from(schema.organization),
  ]);
  const total = Number(totalRow?.n ?? 0);
  const page = clampPage(opts.page ?? 1, total, pageSize);

  const rows = await db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      slug: schema.organization.slug,
      mode: schema.organization.mode,
      deletedAt: schema.organization.deletedAt,
      createdAt: schema.organization.createdAt,
      memberCount,
    })
    .from(schema.organization)
    .leftJoin(schema.member, eq(schema.member.organizationId, schema.organization.id))
    .where(where)
    .groupBy(schema.organization.id)
    .having(having)
    .orderBy(desc(schema.organization.createdAt), desc(schema.organization.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return {
    items: rows.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      mode: o.mode,
      memberCount: o.memberCount,
      deleted: o.deletedAt !== null,
      isProtected: protectedIds.has(o.id),
      createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : null,
    })),
    total,
    grandTotal: Number(grandRow?.n ?? 0),
    page,
    pageSize,
    totalPages: pageCount(total, pageSize),
  };
}

/** Every user, newest first, with server-side search, filter and pagination. */
export async function listDirectoryUsers(opts: {
  q?: string;
  filter?: UserFilter;
  page?: number;
  pageSize?: number;
}): Promise<DirectoryPage<DirectoryUserRow>> {
  const pageSize = opts.pageSize ?? DIRECTORY_PAGE_SIZE;
  const filter = opts.filter ?? "all";
  const admins = adminAllowlist();
  const emailLower = sql`lower(${schema.user.email})`;

  const conditions: Array<SQL | undefined> = [];
  const q = opts.q?.trim();
  if (q) {
    conditions.push(
      or(
        contains(schema.user.name, q),
        contains(schema.user.email, q),
        contains(schema.user.id, q),
      ),
    );
  }
  if (filter === "admins") {
    conditions.push(admins.length > 0 ? inArray(emailLower, admins) : sql`0 = 1`);
  } else if (filter === "standard" && admins.length > 0) {
    conditions.push(notInArray(emailLower, admins));
  } else if (filter === "verified") {
    conditions.push(eq(schema.user.emailVerified, true));
  } else if (filter === "unverified") {
    conditions.push(eq(schema.user.emailVerified, false));
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [[totalRow], [grandRow]] = await Promise.all([
    db.select({ n: count() }).from(schema.user).where(where),
    db.select({ n: count() }).from(schema.user),
  ]);
  const total = Number(totalRow?.n ?? 0);
  const page = clampPage(opts.page ?? 1, total, pageSize);

  const rows = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      emailVerified: schema.user.emailVerified,
      createdAt: schema.user.createdAt,
      deletionRequestedAt: schema.user.deletionRequestedAt,
      membershipCount: count(schema.member.id),
    })
    .from(schema.user)
    .leftJoin(schema.member, eq(schema.member.userId, schema.user.id))
    .where(where)
    .groupBy(schema.user.id)
    .orderBy(desc(schema.user.createdAt), desc(schema.user.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const adminSet = new Set(admins);
  return {
    items: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      createdAt: u.createdAt?.toISOString() ?? null,
      pendingDeletion: u.deletionRequestedAt !== null,
      membershipCount: u.membershipCount,
      emailVerified: Boolean(u.emailVerified),
      isPlatformAdmin: adminSet.has(u.email.trim().toLowerCase()),
    })),
    total,
    grandTotal: Number(grandRow?.n ?? 0),
    page,
    pageSize,
    totalPages: pageCount(total, pageSize),
  };
}
