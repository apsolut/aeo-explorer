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
  it("rebuilds authorize from client_id + redirect_uri (proxy forces prompt=consent)", () => {
    const path = mcpAuthorizeResumePath(
      new URLSearchParams(
        "client_id=cli&redirect_uri=https://cli.example/cb&response_type=code&state=s1",
      ),
    );
    expect(path).toBeTruthy();
    const url = new URL(path as string, "https://www.aeo-explorer.de");
    expect(url.pathname).toBe("/api/auth/oauth2/authorize");
    expect(url.searchParams.get("client_id")).toBe("cli");
    expect(url.searchParams.get("redirect_uri")).toBe("https://cli.example/cb");
    expect(url.searchParams.get("state")).toBe("s1");
  });

  it("forwards a signed login-page query unchanged except next", () => {
    const path = mcpAuthorizeResumePath(
      new URLSearchParams(
        "client_id=cli&redirect_uri=https%3A%2F%2Fcli.example%2Fcb&response_type=code&state=s1&exp=99&ba_iat=5&sig=abc&next=%2Fapp",
      ),
    );
    const url = new URL(path as string, "https://www.aeo-explorer.de");
    expect(url.pathname).toBe("/api/auth/oauth2/authorize");
    expect(url.searchParams.get("sig")).toBe("abc");
    expect(url.searchParams.get("exp")).toBe("99");
    expect(url.searchParams.get("ba_iat")).toBe("5");
    expect(url.searchParams.has("next")).toBe(false);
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
    expect(path?.startsWith("/api/auth/oauth2/authorize?")).toBe(true);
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
  it("encodes the signed consent query into next", () => {
    const href = consentSignInRedirect(
      new URLSearchParams("client_id=cli&scope=openid&sig=abc&exp=1"),
    );
    const url = new URL(href, "https://www.aeo-explorer.de");
    expect(url.pathname).toBe("/auth/sign-in");
    const next = url.searchParams.get("next");
    expect(next).toContain("sig=abc");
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
    expect(isMcpKillSwitchPath("/api/auth/oauth2/authorize")).toBe(true);
    expect(isMcpKillSwitchPath("/api/auth/mcp/token/")).toBe(true);
    expect(isMcpKillSwitchPath("/api/auth/mcp/register")).toBe(true);
    expect(isMcpKillSwitchPath("/api/auth/oauth2/token")).toBe(true);
    expect(isMcpKillSwitchPath("/api/auth/oauth2/register")).toBe(true);
    expect(isMcpKillSwitchPath("/api/mcp")).toBe(true);
    expect(isMcpKillSwitchPath("/api/auth/sign-in/email")).toBe(false);
  });
});
