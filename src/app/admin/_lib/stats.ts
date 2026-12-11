import "server-only";

import { count, desc, eq, ne, sql } from "drizzle-orm";

import { protectedOrgIds } from "@/lib/config/protected-orgs";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { jobStatusCounts } from "@/lib/jobs/runner";

export const JOB_STATUS_ORDER = ["pending", "running", "done", "failed", "dead"] as const;
export type JobStatusName = (typeof JOB_STATUS_ORDER)[number];

export interface PlatformStats {
  users: number;
  usersPendingDeletion: number;
  workspaces: number;
  workspacesDeleting: number;
  /** Tracked questions on a scheduled (non-manual) cadence across all workspaces. */
  scheduledScans: number;
  jobs: Record<JobStatusName, number>;
}

async function scalar(query: Promise<Array<{ n: number }>>): Promise<number> {
  const [row] = await query;
  return Number(row?.n ?? 0);
}

/** Platform-wide counts for the KPI row. Counts only — no tenant content. */
export async function loadPlatformStats(): Promise<PlatformStats> {
  const [users, usersPending, workspaces, workspacesDeleting, scheduledScans, jobCounts] =
    await Promise.all([
      scalar(db.select({ n: count() }).from(schema.user)),
      scalar(
        db
          .select({ n: count() })
          .from(schema.user)
          .where(sql`${schema.user.deletionRequestedAt} is not null`),
      ),
      scalar(db.select({ n: count() }).from(schema.organization)),
      scalar(
        db
          .select({ n: count() })
          .from(schema.organization)
          .where(sql`${schema.organization.deletedAt} is not null`),
      ),
      scalar(
        db
          .select({ n: count() })
          .from(schema.aeoQueries)
          .where(ne(schema.aeoQueries.cadence, "manual")),
      ),
      jobStatusCounts(),
    ]);

  const jobs = { pending: 0, running: 0, done: 0, failed: 0, dead: 0 } satisfies Record<
    JobStatusName,
    number
  >;
  for (const row of jobCounts) {
    if (row.status in jobs) jobs[row.status as JobStatusName] = Number(row.count);
  }
  return {
    users,
    usersPendingDeletion: usersPending,
    workspaces,
    workspacesDeleting,
    scheduledScans,
    jobs,
  };
}

export interface DirectoryOrg {
  id: string;
  name: string;
  slug: string;
  mode: string;
  deleted: boolean;
  isProtected: boolean;
  memberCount: number;
  createdAt: string | null;
}

export interface DirectoryUser {
  id: string;
  name: string;
  email: string;
  createdAt: string | null;
  pendingDeletion: boolean;
  membershipCount: number;
}

/** Every workspace and user, newest first (the Directory tab + overview "newest"). */
export async function loadDirectory(): Promise<{ orgs: DirectoryOrg[]; users: DirectoryUser[] }> {
  const protectedIds = protectedOrgIds();

  const orgs = await db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      slug: schema.organization.slug,
      mode: schema.organization.mode,
      deletedAt: schema.organization.deletedAt,
      createdAt: schema.organization.createdAt,
      memberCount: count(schema.member.id),
    })
    .from(schema.organization)
    .leftJoin(schema.member, eq(schema.member.organizationId, schema.organization.id))
    .groupBy(schema.organization.id)
    .orderBy(desc(schema.organization.createdAt));

  const users = await db
    .select({
      id: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      createdAt: schema.user.createdAt,
      deletionRequestedAt: schema.user.deletionRequestedAt,
      membershipCount: count(schema.member.id),
    })
    .from(schema.user)
    .leftJoin(schema.member, eq(schema.member.userId, schema.user.id))
    .groupBy(schema.user.id)
    .orderBy(desc(schema.user.createdAt));

  return {
    orgs: orgs.map((o) => ({
      id: o.id,
      name: o.name,
      slug: o.slug,
      mode: o.mode,
      memberCount: o.memberCount,
      deleted: o.deletedAt !== null,
      isProtected: protectedIds.has(o.id),
      createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : null,
    })),
    users: users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      createdAt: u.createdAt?.toISOString() ?? null,
      pendingDeletion: u.deletionRequestedAt !== null,
      membershipCount: u.membershipCount,
    })),
  };
}

/** Deterministic (UTC) timestamp so server and client render identically. */
export function formatTimestamp(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return `${new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(d)} UTC`;
}

export function formatDay(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
}
