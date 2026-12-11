import { AuditLogPanel } from "@/features/settings/components/audit-log-panel";
import { ExportDataButton } from "@/features/settings/components/export-data-button";
import { isProtectedOrg } from "@/lib/config/protected-orgs";
import { listAuditEvents } from "@/lib/lifecycle";
import { can, getAppContext } from "@/lib/tenancy";
import { ErrorBoundary, SectionHeading } from "@/shared/components";

/** Phase 9b: thin audit log + data export, visible to owners/admins. */
export default async function AuditSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);

  if (!can(ctx.member.role, "org:update")) {
    return (
      <section className="flex flex-col gap-2">
        <SectionHeading title="Audit log" />
        <p className="text-sm text-muted-foreground">
          Only owners and admins can view the audit log.
        </p>
      </section>
    );
  }

  // Same rule the archive route enforces: owner/admin, showcase owner-only.
  const canExportArchive =
    can(ctx.member.role, "org:update") &&
    (!isProtectedOrg(ctx.org.id) || ctx.member.role === "owner");

  const events = await listAuditEvents(ctx).catch(() => []);
  const entries = events.map((event) => ({
    id: event.id,
    action: event.action,
    actor: event.actorName ?? (event.actorMemberId ? "Former member" : "System"),
    target: event.target ?? "—",
    createdAt: event.createdAt.toISOString(),
  }));

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-4">
        <SectionHeading title="Audit log" />
        <p className="text-sm text-muted-foreground">
          Security-relevant workspace events: member and role changes, exports, and deletion
          requests.
        </p>
        <ErrorBoundary>
          <AuditLogPanel entries={entries} />
        </ErrorBoundary>
      </section>
      <section className="flex flex-col gap-4">
        <SectionHeading title="Data export" />
        <p className="text-sm text-muted-foreground">
          Everything in this workspace — prompts, runs, verbatim engine answers, citations,
          competitors, notes, chats, usage — as CSV + JSON in one zip, downloaded directly. This is
          the data-portability path the privacy policy references.
        </p>
        <div>
          <ExportDataButton orgSlug={orgSlug} allowed={canExportArchive} />
        </div>
      </section>
    </div>
  );
}
