import type { Metadata } from "next";

import { DocsShell } from "../docs-shell";

export const metadata: Metadata = {
  title: "Configuration | Docs",
  description: "Environment variables, theming, defaults, and the rules enforced by the kit.",
};

export default function ConfigurationPage() {
  return (
    <DocsShell>
      <div className="max-w-3xl space-y-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Configuration</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            All configuration flows through a small number of well-guarded files.
          </p>
        </div>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Environment</h2>
          <p>
            <strong>Golden rule:</strong> <code>process.env</code> is only read inside{" "}
            <code>src/lib/config/env.ts</code> (Zod validated). Import <code>env</code> from there
            everywhere else.
          </p>
          <p className="text-sm text-muted-foreground">
            Tunable defaults that are safe to change in production live in{" "}
            <code>src/lib/config/defaults.ts</code> and are marked with comments.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Theming</h2>
          <p>
            Three data themes (<code>signal</code>, <code>paper</code>, <code>terminal</code>) +
            dark mode. All colors go through semantic tokens defined in <code>globals.css</code>.
            Never use raw palette classes or import recharts directly — the boundary checks will
            fail.
          </p>
          <p>
            Visit <code>/dev/visual</code> (self-hosted &amp; local installs) to see every component
            in every theme combination.
          </p>
        </section>
      </div>
    </DocsShell>
  );
}
