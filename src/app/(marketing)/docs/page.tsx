import { ArrowRight, BookOpen, Code2, Shield, Sparkles, Terminal } from "lucide-react";
import type { Metadata } from "next";
import { pageSocial } from "@/lib/config/site";
import Link from "next/link";

import { Button } from "@/shared/components/ui/button";
import { DocsShell } from "./docs-shell";

export const metadata: Metadata = {
  title: "Docs",
  description:
    "How AEO Explorer measures brand visibility in AI answers: what a check runs, how mentions are detected, and how share of voice is calculated.",
  alternates: { canonical: "/docs" },
  ...pageSocial({
    title: "Docs",
    description:
      "How AEO Explorer measures brand visibility in AI answers: what a check runs, how mentions are detected, and how share of voice is calculated.",
    path: "/docs",
  }),
};

export default function DocsOverviewPage() {
  return (
    <DocsShell>
      <div className="space-y-12">
        {/* Hub header */}
        <div>
          <div className="text-xs font-medium uppercase tracking-[2px] text-muted-foreground">
            Documentation
          </div>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">AEO Explorer Docs</h1>
          <p className="mt-3 max-w-prose text-lg text-muted-foreground">
            How AEO Explorer tracks brand visibility in AI answers — Monitor, Models, Competitors,
            citations &amp; action plans — plus the multi-tenant engineering underneath it.
          </p>
          <div className="mt-3 rounded border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
            <strong>New to the product?</strong> Read the{" "}
            <Link href="/docs/getting-started" className="font-medium underline">
              getting started guide
            </Link>{" "}
            for step-by-step login, team invites, and how to use Monitor / Models / Competitors.
          </div>

          {/* Highlights */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 not-prose">
            {[
              { icon: Shield, label: "Org-scoped by default", sub: "Every query & action" },
              { icon: Code2, label: "Golden wrappers", sub: "orgAction + getOrgDb" },
              { icon: Sparkles, label: "AI first-class", sub: "Versioned prompts + budgets" },
              {
                icon: Terminal,
                label: "Production gates",
                sub: "Typecheck • lint • test • build",
              },
            ].map(({ icon: Icon, label, sub }) => (
              <div
                key={label}
                className="flex items-start gap-3 rounded-xl border bg-card/60 p-3.5 text-sm"
              >
                <div className="mt-0.5 rounded-md border bg-background p-1.5 text-primary">
                  <Icon className="size-4" />
                </div>
                <div>
                  <div className="font-medium leading-tight">{label}</div>
                  <div className="text-xs text-muted-foreground">{sub}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 not-prose">
            <Button asChild size="sm" variant="default">
              <Link href="/auth/sign-up">
                Create a workspace
                <ArrowRight className="ml-1.5 size-4" />
              </Link>
            </Button>
            <span className="text-xs text-muted-foreground">
              The <code className="font-mono">/dev/visual</code> component gallery ships with
              self-hosted &amp; local installs.
            </span>
          </div>
        </div>

        {/* Browse the docs - cards for subpages */}
        <div>
          <h2 className="text-xl font-semibold tracking-tight mb-4">Browse the docs</h2>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                href: "/docs/getting-started",
                icon: BookOpen,
                title: "Getting Started",
                desc: "First steps, connecting a key, and how to explore the live surfaces.",
              },
              {
                href: "/docs/setup",
                icon: Terminal,
                title: "Setup",
                desc: "Install, environment, migrations, and the first sign-up flow.",
              },
              {
                href: "/docs/configuration",
                icon: Code2,
                title: "Configuration",
                desc: "Env, theming, tunable defaults, and the rules you should know.",
              },
              {
                href: "/docs/tenancy",
                icon: Shield,
                title: "Tenancy & Organizations",
                desc: "How org scoping, getAppContext, and orgAction work across the kit.",
              },
              {
                href: "/docs/database",
                icon: Terminal,
                title: "Database",
                desc: "getOrgDb, schema rules, migrations (expand-contract), and reflective tables.",
              },
              {
                href: "/docs/ai",
                icon: Sparkles,
                title: "AI",
                desc: "definePrompt, generateWithUsage, budgets, versioning, and metering.",
              },
              {
                href: "/docs/production",
                icon: Shield,
                title: "Production & Lifecycle",
                desc: "Jobs, deletion (two-tier), exports, and real deployment considerations.",
              },
            ].map(({ href, icon: Icon, title, desc }) => (
              <Link
                key={href}
                href={href}
                className="group rounded-xl border bg-card p-5 transition hover:border-primary/40 hover:shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <div className="rounded-md border bg-background p-2 text-primary group-hover:bg-primary/10">
                    <Icon className="size-4" />
                  </div>
                  <div className="font-semibold">{title}</div>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{desc}</p>
                <div className="mt-4 text-xs text-primary group-hover:underline">Read guide →</div>
              </Link>
            ))}
          </div>
        </div>

        <div className="border-t pt-6 text-sm text-muted-foreground">
          Looking for more detail? The source code in this repository is the reference. All changes
          should still pass lint, typecheck and the unit tests.
        </div>
      </div>
    </DocsShell>
  );
}
