import { count, desc, eq } from "drizzle-orm";

import { protectedOrgIds } from "@/lib/config/protected-orgs";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { DirectoryClient } from "./directory-client";

/**
 * Master-admin directory: every workspace and every user on the platform, with
 * immediate hard-delete actions. Page access is gated by the /admin layout;
 * the actions re-check the allowlist themselves.
 */
export default async function AdminDirectoryPage() {
  const protectedIds = protectedOrgIds();

  const orgs = await db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      slug: schema.organization.slug,
      mode: schema.organization.mode,
      deletedAt: schema.organization.deletedAt,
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

  return (
    <DirectoryClient
      orgs={orgs.map((o) => ({
        ...o,
        deleted: o.deletedAt !== null,
        isProtected: protectedIds.has(o.id),
      }))}
      users={users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        createdAt: u.createdAt?.toISOString() ?? null,
        pendingDeletion: u.deletionRequestedAt !== null,
        membershipCount: u.membershipCount,
      }))}
    />
  );
}
