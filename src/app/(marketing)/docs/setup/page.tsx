import type { Metadata } from "next";

import { DocsShell } from "../docs-shell";

export const metadata: Metadata = {
  title: "Setup | Docs",
  description: "Install, configure, migrate, and get your first workspace running.",
};

export default function SetupPage() {
  return (
    <DocsShell>
      <div className="max-w-3xl space-y-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Setup</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            From zero to a running multi-tenant workspace.
          </p>
        </div>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Commands</h2>
          <pre className="overflow-x-auto rounded-xl border bg-card p-4 text-sm">
            <code>{`pnpm install
cp .env.example .env.local
pnpm db:migrate
pnpm dev`}</code>
          </pre>
          <p className="text-sm text-muted-foreground">
            Magic links are printed to the terminal in development. No external email service
            required locally.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">First run</h2>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>Sign up creates a personal organization automatically (race-safe).</li>
            <li>You are immediately inside the authenticated shell with sidebar + topbar.</li>
            <li>The onboarding wizard collects basic profile info on first visit.</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Database</h2>
          <p>
            We use Turso (libSQL) + Drizzle. After changing schema files you must run{" "}
            <code>pnpm db:generate</code> then <code>pnpm db:migrate</code>. Never skip the generate
            step.
          </p>
        </section>
      </div>
    </DocsShell>
  );
}
