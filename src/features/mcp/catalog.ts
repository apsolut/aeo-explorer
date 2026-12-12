/**
 * Single source of truth for the MCP tools served by src/app/api/[transport]/route.ts.
 * The route registers its tools with these names and descriptions, and the
 * /app/[orgSlug]/mcp page renders this list, so the docs can't drift from
 * the code (catalog.test.ts checks the route registers exactly these).
 */

export const MCP_ENDPOINT_PATH = "/api/mcp";

export type McpToolDoc = {
  name: "list_workspaces" | "visibility_overview" | "brand_mentions" | "recent_citations";
  /** Description sent to MCP clients (tools/list). */
  description: string;
  /** Plain-English summary for the setup page. */
  summary: string;
  /** Inputs, as the route's zod schema defines them. */
  inputs: string[];
  /**
   * true = reads workspace data, so it counts as a "question" against the MCP
   * fair-usage cap (4 per 7 days on the live showcase). list_workspaces is
   * discovery only and does not. catalog.test.ts checks the route agrees.
   */
  countsAsQuestion: boolean;
};

export const MCP_TOOLS: readonly McpToolDoc[] = [
  {
    name: "list_workspaces",
    description:
      "List the AEO Explorer workspaces the authenticated user belongs to. Use a workspace slug with the other tools.",
    summary: "Your workspaces, your role in each, and the slug to pass to the other tools.",
    inputs: ["none (up to 50 workspaces)"],
    countsAsQuestion: false,
  },
  {
    name: "visibility_overview",
    description:
      "AI-visibility overview for one workspace: monitored query counts, per-brand share of AI answers, run recency. Read-only summary.",
    summary:
      "How many questions you track, how often each brand shows up in AI answers, and when the last check ran.",
    inputs: ["workspace (slug)"],
    countsAsQuestion: true,
  },
  {
    name: "brand_mentions",
    description:
      "Ranked brand/competitor mentions across AI answers in a workspace over the last N days (default 30). Read-only.",
    summary: "You and your competitors, ranked by how often AI answers mention them.",
    inputs: ["workspace (slug)", "days (1–90, default 30)"],
    countsAsQuestion: true,
  },
  {
    name: "recent_citations",
    description:
      "Most recent sources cited by AI models when answering this workspace's monitored queries. Read-only, capped at 20.",
    summary: "The latest sources AI engines cited when answering your questions.",
    inputs: ["workspace (slug)", "limit (1–20, default 10)"],
    countsAsQuestion: true,
  },
] as const;

export function mcpToolDescription(name: McpToolDoc["name"]): string {
  const tool = MCP_TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`Unknown MCP tool ${name}`);
  return tool.description;
}

/** Setup snippets for the page. Pure so they can be unit-tested. */
export function mcpSnippets(endpoint: string) {
  return {
    claudeDesktop: JSON.stringify(
      { mcpServers: { "aeo-explorer": { command: "npx", args: ["-y", "mcp-remote", endpoint] } } },
      null,
      2,
    ),
    claudeCode: `claude mcp add --transport http aeo-explorer ${endpoint}`,
    cursor: JSON.stringify({ mcpServers: { "aeo-explorer": { url: endpoint } } }, null, 2),
  };
}
