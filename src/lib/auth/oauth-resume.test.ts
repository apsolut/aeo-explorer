import { describe, expect, it } from "vitest";
import {
  consentSignInRedirect,
  isMcpAuthorizeResume,
  isMcpDisabled,
  isMcpKillSwitchPath,
  mcpAuthorizeResumePath,
  postAuthPath,
} from "./oauth-resume";

describe("mcpAuthorizeResumePath", () => {
  it("rebuilds authorize from client_id + redirect_uri and forces prompt=consent", () => {
    const path = mcpAuthorizeResumePath(
      new URLSearchParams(
        "client_id=cli&redirect_uri=https://cli.example/cb&response_type=code&state=s1",
      ),
    );
    expect(path).toBeTruthy();
    const url = new URL(path as string, "https://www.aeo-explorer.de");
    expect(url.pathname).toBe("/api/auth/mcp/authorize");
    expect(url.searchParams.get("client_id")).toBe("cli");
    expect(url.searchParams.get("redirect_uri")).toBe("https://cli.example/cb");
    expect(url.searchParams.getAll("prompt")).toEqual(["consent"]);
  });

  it("returns null without OAuth params", () => {
    expect(mcpAuthorizeResumePath(new URLSearchParams("next=/app"))).toBeNull();
  });

  it("does not treat redirect_uri as a next target", () => {
    const path = mcpAuthorizeResumePath({
      client_id: "cli",
      redirect_uri: "https://evil.example/steal",
      response_type: "code",
    });
    expect(path?.startsWith("/api/auth/mcp/authorize?")).toBe(true);
    expect(path).not.toContain("https://evil.example/steal?");
  });
});

describe("postAuthPath", () => {
  it("resumes authorize when next is unset and OAuth params are present", () => {
    const path = postAuthPath(
      new URLSearchParams("client_id=cli&redirect_uri=https://cli.example/cb&response_type=code"),
      null,
    );
    expect(isMcpAuthorizeResume(path)).toBe(true);
  });

  it("keeps an explicit consent next over OAuth params", () => {
    const next = "/auth/mcp-consent?consent_code=abc&client_id=cli";
    expect(postAuthPath(new URLSearchParams("client_id=other"), next)).toBe(next);
  });

  it("defaults to /app with no next and no OAuth params", () => {
    expect(postAuthPath(new URLSearchParams(), null)).toBe("/app");
  });
});

describe("consentSignInRedirect", () => {
  it("encodes consent_code and client_id into next", () => {
    const href = consentSignInRedirect({
      consent_code: "code-1",
      client_id: "cli",
      scope: "openid",
    });
    const url = new URL(href, "https://www.aeo-explorer.de");
    expect(url.pathname).toBe("/auth/sign-in");
    const next = url.searchParams.get("next");
    expect(next).toContain("consent_code=code-1");
    expect(next).toContain("client_id=cli");
    expect(next).toContain("scope=openid");
  });
});

describe("isMcpDisabled / kill-switch paths", () => {
  it("treats 1/true/yes/* as disabled", () => {
    const prev = process.env.MCP_DISABLED;
    try {
      process.env.MCP_DISABLED = "1";
      expect(isMcpDisabled()).toBe(true);
      process.env.MCP_DISABLED = "false";
      expect(isMcpDisabled()).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.MCP_DISABLED;
      else process.env.MCP_DISABLED = prev;
    }
  });

  it("covers authorize, token, register, and the tool route", () => {
    expect(isMcpKillSwitchPath("/api/auth/mcp/authorize")).toBe(true);
    expect(isMcpKillSwitchPath("/api/auth/mcp/token/")).toBe(true);
    expect(isMcpKillSwitchPath("/api/auth/mcp/register")).toBe(true);
    expect(isMcpKillSwitchPath("/api/mcp")).toBe(true);
    expect(isMcpKillSwitchPath("/api/auth/sign-in/email")).toBe(false);
  });
});
