import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tenancy & Organizations | Docs",
  description:
    "The core multi-tenancy contract: getAppContext, orgAction, and per-tenant uniqueness.",
};

import { DocsShell } from "../docs-shell";

export default function TenancyPage() {
  return (
    <DocsShell>
      <div className="max-w-3xl space-y-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Tenancy &amp; Organizations</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            Every surface under <code>/app/[orgSlug]</code> is strictly scoped.
          </p>
        </div>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">The golden flow</h2>
          <ol className="list-decimal space-y-2 pl-5">
            <li>Middleware does an optimistic cookie check.</li>
            <li>
              <code>getAppContext(orgSlug)</code> in the layout resolves the org, member, and role
              or returns 404.
            </li>
            <li>
              Feature queries use <code>getOrgDb(ctx)</code> + an explicit{" "}
              <code>eq(....orgId, ctx.org.id)</code> filter.
            </li>
            <li>
              All mutations go through <code>orgAction</code> (zod schema → resolve context →
              <code>assertCan</code> → handler).
            </li>
          </ol>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Cross-org access</h2>
          <p>
            Accessing another org’s data always returns 404 (never 403). This is intentional — it
            makes enumeration attacks useless and keeps error handling simple.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Per-tenant uniqueness</h2>
          <p>
            User-facing unique fields use composite <code>UNIQUE(org_id, ...)</code> constraints at
            the database level. The application catches the typed error instead of doing
            check-then-insert.
          </p>
        </section>
      </div>
    </DocsShell>
  );
}
