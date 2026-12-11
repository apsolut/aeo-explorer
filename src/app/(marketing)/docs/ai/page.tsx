import type { Metadata } from "next";

import { DocsShell } from "../docs-shell";

export const metadata: Metadata = {
  title: "AI | Docs",
  description: "Prompt versioning, usage metering, budgets, and safe generation in the kit.",
};

export default function AIPage() {
  return (
    <DocsShell>
      <div className="max-w-3xl space-y-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">AI</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            AI is a first-class citizen with strong guardrails.
          </p>
        </div>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">definePrompt (Rule 12)</h2>
          <p>
            Every prompt that produces stored output must be defined with <code>definePrompt</code>.
            It records <code>model</code> and <code>prompt_version</code>. Changing the prompt
            template requires bumping the version and passing the golden eval set.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Generation &amp; Metering</h2>
          <p>
            Use <code>generateWithUsage</code>. It performs kill-switch + budget preflight (with
            re-check), calls the provider, and records a <code>usage_events</code> row with cost.
          </p>
          <p className="text-sm text-muted-foreground">
            The chat route is the reference implementation for rate limiting, preflight, tool use,
            and proper <code>onFinish</code>/<code>onError</code> handlers.
          </p>
        </section>
      </div>
    </DocsShell>
  );
}
