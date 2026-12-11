import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Database | Docs",
  description:
    "Schema rules, getOrgDb, migrations, and the reflective registry for deletion/export.",
};

import { DocsShell } from "../docs-shell";

export default function DatabasePage() {
  return (
    <DocsShell>
      <div className="max-w-3xl space-y-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Database</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            Raw client access is forbidden outside <code>src/lib</code>.
          </p>
        </div>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Rules (non-negotiable)</h2>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>
              Every domain table must have an <code>org_id</code> column + index.
            </li>
            <li>
              Ownership is modeled with <code>*_member_id</code> columns.
            </li>
            <li>
              User-facing uniqueness is a composite <code>UNIQUE(org_id, ...)</code> at the DB
              level.
            </li>
            <li>
              New tables must be added to the barrel and registered in the reflective
              <code>orgScopedTables()</code> list (used by deletion and export jobs).
            </li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Migrations</h2>
          <p>
            We follow expand-contract only. Additive change first, backfill via job if needed, then
            contract in a later deploy. Destructive changes and the code that depends on them are
            never shipped together.
          </p>
        </section>
      </div>
    </DocsShell>
  );
}
