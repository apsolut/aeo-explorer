import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "./version";

describe("APP_VERSION", () => {
  it("matches package.json", () => {
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
    expect(APP_VERSION).toBe(pkg.version);
  });

  it("is what the MCP server reports", () => {
    const route = readFileSync(
      path.join(process.cwd(), "src/app/api/[transport]/route.ts"),
      "utf8",
    );
    expect(route).toContain('serverInfo: { name: "aeo-explorer", version: APP_VERSION }');
  });
});
