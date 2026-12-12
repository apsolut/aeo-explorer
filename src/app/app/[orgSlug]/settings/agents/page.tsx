import { ConnectedAgents } from "@/features/settings/components/connected-agents";
import { loadUserOauthClients } from "@/lib/auth/oauth-grants";
import { env } from "@/lib/config/env";
import { getAppContext } from "@/lib/tenancy";
import { SectionHeading } from "@/shared/components";
import { CopyButton } from "@/shared/components/data-display/copy-button";
import { Badge } from "@/shared/components/ui/badge";

/**
 * Per-workspace MCP / AI-agent access page. The MCP endpoint itself is
 * platform-wide and user-scoped (one OAuth connection per human, workspace
 * chosen per tool call) — this page exists so each workspace can discover it
 * and copy ready-made setup snippets with its own slug filled in.
 * Tools are read-only by design; see src/app/api/[transport]/route.ts.
 */

const TOOLS = [
  {
    name: "list_workspaces",
    blurb: "Your workspaces and roles — the starting point for every session.",
  },
  {
    name: "visibility_overview",
    blurb: "Monitored query counts, per-brand share of AI answers, run recency.",
  },
  {
    name: "brand_mentions",
    blurb: "Ranked brand and competitor mentions across AI answers (up to 90 days).",
  },
  {
    name: "recent_citations",
    blurb: "The sources AI models cited most recently for your monitored queries.",
  },
] as const;

function Snippet({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex items-start gap-2 rounded-lg border bg-card px-3 py-2">
        <code className="min-w-0 flex-1 whitespace-pre-wrap break-all font-mono text-xs leading-relaxed">
          {value}
        </code>
        <CopyButton value={value} />
      </div>
    </div>
  );
}

export default async function AgentsSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);

  const baseUrl = (
    env.BETTER_AUTH_URL ??
    env.NEXT_PUBLIC_APP_URL ??
    "http://localhost:5173"
  ).replace(/\/$/, "");
  const mcpUrl = `${baseUrl}/api/mcp`;
  const connected = await loadUserOauthClients(ctx.user.id);

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <SectionHeading title="AI Agents (MCP)" />
          <Badge variant="secondary">read-only</Badge>
        </div>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Connect Claude, Cursor, or any MCP client to AEO Explorer. The agent signs in as{" "}
          <span className="font-medium text-foreground">you</span> via OAuth and can then read —
          never change — the workspaces you belong to. It cannot start runs, spend API budget, or
          modify anything.
        </p>
        <Snippet label="MCP endpoint" value={mcpUrl} />
        <Snippet label={`This workspace's slug (agents pass it to tools)`} value={ctx.org.slug} />
      </section>

      <section className="flex flex-col gap-4">
        <SectionHeading title="Setup" />
        <Snippet
          label="Claude Code (terminal)"
          value={`claude mcp add --transport http aeo-explorer ${mcpUrl}`}
        />
        <p className="text-sm text-muted-foreground">
          Claude (web/desktop): Settings → Connectors → Add custom connector → paste the endpoint
          URL. Cursor: Settings → MCP → Add server (streamable HTTP). Your browser opens the normal
          sign-in page once; after that the connection is remembered.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <SectionHeading title="Connected agents" />
        <p className="text-sm text-muted-foreground">
          Revoke a client to invalidate its access and refresh tokens immediately.
        </p>
        {connected.ok ? (
          <ConnectedAgents orgSlug={ctx.org.slug} clients={connected.clients} />
        ) : (
          <p
            role="status"
            data-testid="connected-agents-unavailable"
            className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground"
          >
            The list of connected agents could not be loaded right now. Your setup snippets above
            still work. Please try again in a minute; if this keeps happening, ask the operator to
            apply the latest database migration.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionHeading title="Available tools" />
        <ul className="divide-y rounded-lg border text-sm">
          {TOOLS.map((tool) => (
            <li key={tool.name} className="flex flex-col gap-0.5 px-4 py-3">
              <code className="font-mono text-xs font-medium">{tool.name}</code>
              <span className="text-xs text-muted-foreground">{tool.blurb}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Calls are rate-limited per user. Try: “How visible is {ctx.org.slug} in AI answers this
          month?”
        </p>
      </section>
    </div>
  );
}
