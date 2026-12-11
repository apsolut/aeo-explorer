import type { Metadata } from "next";

import { DocsShell } from "../docs-shell";

export const metadata: Metadata = {
  title: "Getting Started | Docs",
  description: "First steps with AEO Explorer for beta testers and developers using the platform.",
};

export default function GettingStartedPage() {
  return (
    <DocsShell>
      <div className="max-w-3xl space-y-8">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Getting Started</h1>
          <p className="mt-2 text-lg text-muted-foreground">
            For beta testers: sign up, complete onboarding, and start tracking AI visibility in
            minutes. For developers: explore the implementation patterns.
          </p>
        </div>

        <section className="space-y-4 rounded-lg border bg-card p-6">
          <h2 className="text-xl font-semibold tracking-tight">Beta Testers — Start Here</h2>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Create an account at{" "}
              <a href="/auth/sign-up" className="underline">
                /auth/sign-up
              </a>
              . A personal workspace is created automatically.
            </li>
            <li>Complete the 3-step onboarding (profile, workspace, optional team invites).</li>
            <li>
              Go to <strong>Settings → AI Providers</strong> and add an OpenRouter key (or direct
              keys).
            </li>
            <li>
              Open <strong>Monitor</strong>, add 5–10 brand-relevant prompts, and run visibility
              checks.
            </li>
            <li>
              Explore <strong>Models</strong>, <strong>Competitors</strong>, and the dashboard.
            </li>
          </ol>
          <p className="text-sm">
            See the README in the repository for setup, environment variables and deployment.
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">What you get out of the box</h2>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>Multi-tenant auth + organization plugin (Better Auth)</li>
            <li>Strict org scoping on every query and server action</li>
            <li>Design system (3 themes + dark, semantic tokens, chart primitives)</li>
            <li>Dashboard shell, notifications, and a tool-calling workspace chat assistant</li>
            <li>Two-tier deletion (scheduled + grace, immediate via email token)</li>
            <li>AI with prompt versioning, usage metering, and per-org budgets</li>
            <li>Jobs, exports, webhooks, R2 presigned storage</li>
          </ul>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Explore the live surfaces</h2>
          <p>
            After you sign up you land in a personal workspace. The dashboard, Monitor, Settings,
            Notifications, and Chat are all live surfaces — and you join the read-only showcase
            workspace, so there is real data to explore before your first scan.
          </p>
          <p className="text-sm text-muted-foreground">
            The <code>/dev/visual</code> route is the component gallery — the single source of truth
            for how every primitive should look and behave across themes. It ships with self-hosted
            and local installs (hidden on this hosted showcase).
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Next steps (developers)</h2>
          <p className="text-sm text-muted-foreground">
            Running AEO Explorer yourself — locally or self-hosted:
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>
              Go through{" "}
              <a href="/docs/setup" className="underline">
                Setup
              </a>{" "}
              and get a clean local environment running.
            </li>
            <li>
              Read{" "}
              <a href="/docs/tenancy" className="underline">
                Tenancy &amp; Organizations
              </a>{" "}
              to internalize the golden rules of org isolation.
            </li>
            <li>
              Skim{" "}
              <a href="/docs/production" className="underline">
                Production
              </a>{" "}
              before deploying to your own infrastructure.
            </li>
          </ol>
        </section>
      </div>
    </DocsShell>
  );
}
