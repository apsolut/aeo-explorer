import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Production & Lifecycle | Docs",
  description: "Jobs, deletion, exports, and what you need to think about before going live.",
};

import { DocsShell } from "../docs-shell";

export default function ProductionPage() {
  return (
    <DocsShell>
      <div className="max-w-3xl space-y-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Production &amp; Lifecycle</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            The parts that matter when you have real users and data.
          </p>
        </div>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Deletion (two-tier)</h2>
          <p>
            Account and workspace deletion default to scheduled + reversible. There is a grace
            window and a full-screen cancel gate. Immediate erasure (GDPR Art. 17) is a separate
            opt-in path using the confirm-actions email token.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Jobs &amp; Background Work</h2>
          <p>
            Jobs are idempotent. Handlers always check current state before mutating. The worker is
            protected by <code>CRON_SECRET</code>.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Exports &amp; Hard Delete</h2>
          <p>
            The reflective registry (<code>orgScopedTables</code> + member FK columns) drives both
            exports and the cascade on hard delete. If you add a new org-scoped table, register it.
          </p>
        </section>
      </div>
    </DocsShell>
  );
}
