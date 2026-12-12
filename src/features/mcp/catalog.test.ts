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

  it("fair usage: exactly the data tools count as questions, via orgContextFor", () => {
    const questionTools = MCP_TOOLS.filter((t) => t.countsAsQuestion).map((t) => t.name);
    expect(questionTools.sort()).toEqual([
      "brand_mentions",
      "recent_citations",
      "visibility_overview",
    ]);
    // Each question tool resolves its workspace through orgContextFor ...
    expect(routeSource.match(/await orgContextFor\(userId, ipHash, workspace\)/g)?.length).toBe(
      questionTools.length,
    );
    // ... which gates on the fair-usage check before touching the database.
    const gate = routeSource.slice(routeSource.indexOf("async function orgContextFor"));
    expect(gate.indexOf("await askQuestion(userId, ipHash)")).toBeGreaterThan(-1);
    expect(gate.indexOf("await askQuestion(userId, ipHash)")).toBeLessThan(
      gate.indexOf("resolveAppContext("),
    );
    // list_workspaces never goes through orgContextFor.
    const listBlock = routeSource.slice(
      routeSource.indexOf('"list_workspaces"'),
      routeSource.indexOf('"visibility_overview"'),
    );
    expect(listBlock).not.toContain("orgContextFor");
  });

  it("showcase-wide daily call cap guards list_workspaces and every question tool", () => {
    expect(routeSource.match(/await globalGate\(\)/g)?.length).toBe(2); // list_workspaces + orgContextFor
    const listBlock = routeSource.slice(
      routeSource.indexOf('"list_workspaces"'),
      routeSource.indexOf('"visibility_overview"'),
    );
    expect(listBlock).toContain("await globalGate()");
    const gate = routeSource.slice(routeSource.indexOf("async function orgContextFor"));
    expect(gate.indexOf("await globalGate()")).toBeGreaterThan(gate.indexOf("await askQuestion("));
  });

  it("every MCP HTTP request passes the per-IP burst check before auth", () => {
    const wrapper = routeSource.slice(routeSource.indexOf("function withKillSwitch"));
    expect(wrapper.indexOf("checkMcpIpBurst(")).toBeGreaterThan(-1);
    expect(wrapper.indexOf("checkMcpIpBurst(")).toBeLessThan(wrapper.indexOf("inner(req)"));
  });

  it("builds setup snippets for the endpoint", () => {
    const url = `https://example.test${MCP_ENDPOINT_PATH}`;
    const s = mcpSnippets(url);
    expect(JSON.parse(s.cursor)).toEqual({ mcpServers: { "aeo-explorer": { url } } });
    expect(JSON.parse(s.claudeDesktop).mcpServers["aeo-explorer"].args).toContain(url);
    expect(s.claudeCode).toBe(`claude mcp add --transport http aeo-explorer ${url}`);
  });
});
