import { ArrowRight, Cable, Gauge, LockKeyhole, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { MCP_ENDPOINT_PATH, MCP_TOOLS, mcpSnippets } from "@/features/mcp/catalog";
import { McpSetupTabs } from "@/features/mcp/components/setup-tabs";
import { SnippetBlock } from "@/features/mcp/components/snippet-block";
import { env } from "@/lib/config/env";
import { GITHUB_LABEL, GITHUB_URL } from "@/lib/config/links";
import {
  BUILT_IN_LIMITS,
  effectiveMcpRpm,
  formatWindow,
  getMcpFairUsage,
  getShowcaseLimits,
} from "@/lib/showcase/limits";
import { getAppContext } from "@/lib/tenancy";
import { Button } from "@/shared/components/ui/button";

/**
 * Tools → MCP. Explains how to connect the AI you already use to this
 * instance's read-only MCP server (src/app/api/[transport]/route.ts). Tool
 * names and descriptions come from features/mcp/catalog.ts, the same list the
 * route registers, so this page cannot advertise a tool that doesn't exist.
 */

export const metadata = { title: "MCP · Connect your AI" };

type WayIn = {
  use: string;
  to: string;
  guide: { label: string; href: string; external?: boolean };
};

function WayInTable({ rows }: { rows: WayIn[] }) {
  return (
    <div className="overflow-hidden rounded-[18px] border bg-card shadow-sm">
      <div
        aria-hidden="true"
        className="hidden grid-cols-[minmax(0,11rem)_minmax(0,1fr)_minmax(0,12rem)] gap-4 border-b bg-muted/50 px-5 py-2.5 text-[13px] font-bold text-muted-foreground sm:grid"
      >
        <span>Use</span>
        <span>To</span>
        <span>Guide</span>
      </div>
      <ul>
        {rows.map((row) => (
          <li
            key={row.use}
            className="grid gap-1.5 border-b px-5 py-4 last:border-b-0 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_minmax(0,12rem)] sm:items-center sm:gap-4"
          >
            <span className="text-sm font-bold">{row.use}</span>
            <span className="text-sm leading-relaxed text-muted-foreground">{row.to}</span>
            {row.guide.external ? (
              <a
                href={row.guide.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-semibold text-primary hover:underline"
              >
                {row.guide.label} →
              </a>
            ) : (
              <Link
                href={row.guide.href}
                className="text-sm font-semibold text-primary hover:underline"
              >
                {row.guide.label} →
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function LimitRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b py-2.5 last:border-b-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm font-bold text-foreground">{value}</dd>
    </div>
  );
}

export default async function McpPage({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);

  const baseUrl = (env.BETTER_AUTH_URL ?? env.NEXT_PUBLIC_APP_URL ?? "http://localhost:5173")
    .trim()
    .replace(/\/$/, "");
  const endpoint = `${baseUrl}${MCP_ENDPOINT_PATH}`;
  const snippets = mcpSnippets(endpoint);
  const limits = getShowcaseLimits();
  const rpm = effectiveMcpRpm(limits);
  const fairUsage = getMcpFairUsage();
  const fairWindow = formatWindow(fairUsage.windowMs);
  const questionTools = MCP_TOOLS.filter((t) => t.countsAsQuestion).map((t) => t.name);

  return (
    <div className="flex w-full max-w-4xl flex-col gap-8">
      {/* Hero */}
      <section className="fg-headline flex flex-col gap-4 rounded-[18px] border bg-card p-6 shadow-md sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-violet text-white">
            <Cable aria-hidden="true" className="size-5" />
          </span>
          <span className="inline-flex rounded-full bg-coral-soft px-2.5 py-0.5 text-xs font-bold text-foreground">
            Bring your own AI
          </span>
          <span className="inline-flex rounded-full bg-violet-soft px-2.5 py-0.5 text-xs font-bold text-violet">
            Read-only
          </span>
        </div>
        <h1 className="text-[28px] font-extrabold leading-9 tracking-[-0.02em] sm:text-[32px] sm:leading-10">
          Use the AI you already love. Just connect it.
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
          Claude, Codex, Cursor, ChatGPT or any other MCP client can read your AEO Explorer data and
          answer questions like “Which competitor shows up most in AI answers this month?”. It signs
          in as you, sees only your workspaces, and can never change anything, start checks or spend
          budget.
        </p>
      </section>

      {/* Pick the way in */}
      <section aria-labelledby="mcp-way-in" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="mcp-way-in" className="text-lg font-extrabold tracking-tight">
            Pick the way in
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Four ways to use AEO Explorer. MCP is the one this page sets up.
          </p>
        </div>
        <WayInTable
          rows={[
            {
              use: "Live preview",
              to: "See real, capped AI visibility checks in the browser, nothing to install.",
              guide: { label: "Open the overview", href: `/app/${ctx.org.slug}` },
            },
            {
              use: "MCP endpoint",
              to: "Ask the AI you already use about this data, in your own chat window.",
              guide: { label: "Connected apps", href: `/app/${ctx.org.slug}/settings/agents` },
            },
            {
              use: "Self-host (MIT)",
              to: "Run unlimited checks on your own servers with your own AI keys.",
              guide: { label: GITHUB_LABEL, href: GITHUB_URL, external: true },
            },
            {
              use: "Seenlark Managed",
              to: "Have it run for you as a managed cloud or on-premise, with onboarding.",
              guide: { label: "Managed & On-Premise", href: "/managed" },
            },
          ]}
        />
      </section>

      {/* Endpoint */}
      <section
        aria-labelledby="mcp-endpoint"
        className="flex flex-col gap-4 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-col gap-1">
          <h2 id="mcp-endpoint" className="text-lg font-extrabold tracking-tight">
            1. Copy your MCP endpoint
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            One URL for every workspace. Your AI picks the workspace per question.
          </p>
        </div>
        <SnippetBlock label="MCP endpoint" value={endpoint} />
        <SnippetBlock label="This workspace's slug" value={ctx.org.slug} />
      </section>

      {/* Setup */}
      <section
        aria-labelledby="mcp-setup"
        className="flex flex-col gap-4 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-col gap-1">
          <h2 id="mcp-setup" className="text-lg font-extrabold tracking-tight">
            2. Add it to your AI
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Pick your app. The first time, a browser window asks you to sign in and approve access.
          </p>
        </div>
        <McpSetupTabs endpoint={endpoint} snippets={snippets} />
      </section>

      {/* Tools */}
      <section aria-labelledby="mcp-tools" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="mcp-tools" className="text-lg font-extrabold tracking-tight">
            3. What your AI can read
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {MCP_TOOLS.length} read-only tools. Start with list_workspaces, then pass a workspace
            slug to the others.
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {MCP_TOOLS.map((tool) => (
            <li
              key={tool.name}
              className="flex flex-col gap-2 rounded-[18px] border bg-card p-5 shadow-sm"
            >
              <code className="w-fit max-w-full break-all rounded-full bg-violet-soft px-2.5 py-0.5 font-mono text-[13px] font-semibold text-violet">
                {tool.name}
              </code>
              <p className="text-sm leading-relaxed text-foreground">{tool.summary}</p>
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                Inputs: {tool.inputs.join(", ")}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {/* Contract */}
      <section
        aria-labelledby="mcp-contract"
        className="flex flex-col gap-4 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-col gap-1">
          <h2 id="mcp-contract" className="text-lg font-extrabold tracking-tight">
            What you can rely on
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            The plain contract between this server and your AI.
          </p>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          {[
            {
              t: "Gaps are stated, not hidden",
              d: "Engines that were not checked, questions without recent runs and citations without a source URL show up as gaps in the Overview receipt. Many citations have no URL; the tools return them as they are.",
            },
            {
              t: "Live data",
              d: "Every tool call reads straight from the database at that moment. No snapshot, no extra cache in the MCP layer.",
            },
            {
              t: "Explicit limits",
              d: `${rpm} calls per minute per user${limits.mcpDailyLimit !== null ? `, ${limits.mcpDailyLimit} per day` : ""}${limits.maxAnswersPerResponse !== null ? `, up to ${limits.maxAnswersPerResponse} rows per answer` : ""}${fairUsage.enabled ? `, and a fair-usage allowance of ${fairUsage.maxQuestions} questions per ${fairWindow}` : ""}. When rows are cut, the answer says so in a "limit" note.`,
            },
            {
              t: "No hidden prompts",
              d: "The only instruction the server sends is its public usage note: start with list_workspaces, then pass a workspace slug. Tools return JSON data, and the server cannot run checks or call an AI engine for you.",
            },
          ].map((item) => (
            <div key={item.t} className="flex flex-col gap-1 rounded-[14px] bg-muted/50 p-4">
              <dt className="text-sm font-bold">{item.t}</dt>
              <dd className="text-sm leading-relaxed text-muted-foreground">{item.d}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Limits + security */}
      <div className="grid gap-4 md:grid-cols-2">
        <section
          aria-labelledby="mcp-limits"
          className="flex flex-col gap-3 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Gauge aria-hidden="true" className="size-5 shrink-0 text-primary" />
            <h2 id="mcp-limits" className="text-lg font-extrabold tracking-tight">
              Limits
            </h2>
            {limits.enabled ? (
              <span className="inline-flex rounded-full bg-coral-soft px-2.5 py-0.5 text-xs font-bold text-foreground">
                Live showcase limits on
              </span>
            ) : null}
          </div>
          <dl className="flex flex-col">
            <LimitRow label="Calls per minute (per user)" value={String(rpm)} />
            <LimitRow
              label="Calls per day (per user)"
              value={limits.mcpDailyLimit === null ? "No daily cap" : String(limits.mcpDailyLimit)}
            />
            <LimitRow
              label="Rows per answer"
              value={
                limits.maxAnswersPerResponse === null
                  ? "Up to 20 sources, 50 workspaces"
                  : `Up to ${limits.maxAnswersPerResponse}`
              }
            />
            <LimitRow label="Mentions window" value="Up to 90 days" />
            {limits.mcpGlobalDaily !== null ? (
              <LimitRow
                label="Calls per day (all visitors)"
                value={String(limits.mcpGlobalDaily)}
              />
            ) : null}
            {limits.mcpConnectGlobalDaily !== null ? (
              <LimitRow
                label="New connections per day (all visitors)"
                value={String(limits.mcpConnectGlobalDaily)}
              />
            ) : null}
            {limits.mcpConnectIpDaily !== null ? (
              <LimitRow
                label="Connection attempts per network per day"
                value={String(limits.mcpConnectIpDaily)}
              />
            ) : null}
            <LimitRow
              label="Fair usage (questions)"
              value={
                fairUsage.enabled
                  ? `${fairUsage.maxQuestions} per ${fairWindow}`
                  : "No fair-usage cap"
              }
            />
          </dl>
          {fairUsage.enabled ? (
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Fair usage: every data tool ({questionTools.join(", ")}) is one question. After{" "}
              {fairUsage.maxQuestions} questions in {fairWindow}, the next one blocks you, and your
              network, for {fairWindow}. The cap counts per account and per network address
              together, so a new account does not reset it. list_workspaces is free. The block ends
              on its own; the answer tells you when. This is a public demo: it also has site-wide
              daily caps on calls and new connections, so bots cannot use it for spam or attacks. If
              a daily cap is hit, try again tomorrow. For unlimited use, self-host with your own AI
              key (BYOK) or see Seenlark Managed.
            </p>
          ) : null}
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            {limits.enabled
              ? "When an answer is cut short, your AI gets a note saying so. Self-host AEO Explorer (free, MIT) for unlimited use, or see Seenlark Managed."
              : `Built-in safety cap: ${BUILT_IN_LIMITS.mcpCallsPerMinute} calls per minute per user.`}
          </p>
          {limits.enabled ? (
            <Button asChild size="sm" variant="outline" className="w-fit">
              <Link href="/managed">
                Managed & On-Premise <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          ) : null}
        </section>

        <section
          aria-labelledby="mcp-security"
          className="flex flex-col gap-3 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck aria-hidden="true" className="size-5 shrink-0 text-primary" />
            <h2 id="mcp-security" className="text-lg font-extrabold tracking-tight">
              Safe by design
            </h2>
          </div>
          <ul className="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
            <li>Signs in as you with OAuth. No API key to paste or leak.</li>
            <li>Sees only the workspaces you are a member of.</li>
            <li>Read-only: it can't edit data, start checks or spend budget.</li>
            <li>Revoke access any time under Settings → Connected apps.</li>
          </ul>
          <div className="flex flex-col gap-1.5 pt-1">
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
              <LockKeyhole aria-hidden="true" className="size-4 shrink-0" />
              OAuth discovery
            </p>
            <code className="break-all font-mono text-[13px] text-muted-foreground">
              {baseUrl}/.well-known/oauth-authorization-server
            </code>
            <code className="break-all font-mono text-[13px] text-muted-foreground">
              {baseUrl}/.well-known/oauth-protected-resource
            </code>
          </div>
          <Button asChild size="sm" variant="outline" className="w-fit">
            <Link href={`/app/${ctx.org.slug}/settings/agents`}>
              Manage connected apps <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </section>
      </div>
    </div>
  );
}
