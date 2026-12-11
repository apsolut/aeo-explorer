import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MCP_ENDPOINT_PATH, MCP_TOOLS, mcpSnippets, mcpToolDescription } from "./catalog";

const routeSource = readFileSync(
  path.join(process.cwd(), "src/app/api/[transport]/route.ts"),
  "utf8",
);

describe("MCP tool catalog matches the real MCP route", () => {
  it("documents exactly the tools the route registers", () => {
    const registered = [...routeSource.matchAll(/registerTool\(\s*"([a-z_]+)"/g)].map((m) => m[1]);
    expect(registered.sort()).toEqual(MCP_TOOLS.map((t) => t.name).sort());
  });

  it("the route takes its descriptions from the catalog", () => {
    for (const tool of MCP_TOOLS) {
      expect(routeSource).toContain(`mcpToolDescription("${tool.name}")`);
      expect(mcpToolDescription(tool.name)).toBe(tool.description);
    }
  });

  it("every tool is read-only and row-capped in the route", () => {
    expect(routeSource.match(/annotations: READ_ONLY/g)?.length).toBe(MCP_TOOLS.length);
    expect(routeSource.match(/capRows\(/g)?.length).toBe(MCP_TOOLS.length);
  });

  it("builds setup snippets for the endpoint", () => {
    const url = `https://example.test${MCP_ENDPOINT_PATH}`;
    const s = mcpSnippets(url);
    expect(JSON.parse(s.cursor)).toEqual({ mcpServers: { "aeo-explorer": { url } } });
    expect(JSON.parse(s.claudeDesktop).mcpServers["aeo-explorer"].args).toContain(url);
    expect(s.claudeCode).toBe(`claude mcp add --transport http aeo-explorer ${url}`);
  });
});
