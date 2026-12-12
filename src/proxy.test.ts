// @vitest-environment node
/**
 * P0-1 (brandbanta-v2 cross-project review): consentPage is dead config unless
 * the Next.js proxy/middleware layer actually runs on /api/auth/oauth2/authorize
 * and injects prompt=consent. A helper-only test is the false-green they
 * warned about. This file drives:
 *   1. Next's own matcher (`unstable_doesMiddlewareMatch`) against the exported
 *      `config` from src/proxy.ts — the same matcher Next applies in prod
 *   2. The exported `proxy` function (and `middleware` alias) with a real
 *      NextRequest — the same function Next invokes when the matcher hits
 */
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/dist/experimental/testing/server/middleware-testing-utils";
import { describe, expect, it } from "vitest";

import { config, middleware, proxy } from "./proxy";

const ORIGIN = "https://www.aeo-explorer.de";
const AUTHORIZE = "/api/auth/oauth2/authorize";

/** The Next.js docs default — brandbanta-v2's matcher. Excludes /api/. */
const DOCS_EXCLUDE_API = {
  matcher: ["/((?!_next/|api/|.*\\..*).*)"],
};

function authorizeUrl(search = "") {
  return `${ORIGIN}${AUTHORIZE}${search}`;
}

function request(url: string, init?: ConstructorParameters<typeof NextRequest>[1]) {
  return new NextRequest(url, { method: "GET", ...init });
}

function locationOf(res: Response): URL {
  const loc = res.headers.get("location");
  expect(loc, "expected a Location header").toBeTruthy();
  return new URL(loc as string);
}

describe("P0-1: proxy matcher includes MCP authorize", () => {
  it("exported matcher lists /api and /api/:path* (not the docs exclude-api regex)", () => {
    expect(config.matcher).toEqual(["/app", "/app/:path*", "/api", "/api/:path*"]);
    const joined = config.matcher.join(" ");
    expect(joined).not.toMatch(/\(\?!.*api/);
  });

  it("Next's real matcher runs the proxy on /api/auth/oauth2/authorize", () => {
    expect(
      unstable_doesMiddlewareMatch({
        config,
        url: authorizeUrl("?client_id=c&redirect_uri=https://cli.example/cb&response_type=code"),
      }),
    ).toBe(true);
  });

  it("Next's real matcher also runs on the trailing-slash authorize URL", () => {
    expect(
      unstable_doesMiddlewareMatch({
        config,
        url: `${ORIGIN}${AUTHORIZE}/?response_type=code`,
      }),
    ).toBe(true);
  });

  it("the common Next.js exclude-api matcher would NOT run on authorize (the sibling trap)", () => {
    expect(
      unstable_doesMiddlewareMatch({
        config: DOCS_EXCLUDE_API,
        url: authorizeUrl("?response_type=code"),
      }),
    ).toBe(false);
  });

  it("proxy and middleware are the same function Next 16 will invoke", () => {
    expect(middleware).toBe(proxy);
  });
});

describe("P0-1: proxy injects prompt=consent before Better Auth can skip consent", () => {
  it("authorize without prompt redirects to the SAME path with exactly one prompt=consent (no code)", async () => {
    const res = await proxy(
      request(
        authorizeUrl(
          "?client_id=cli_x&redirect_uri=https://evil.example/cb&response_type=code&state=s1",
        ),
      ),
    );
    expect(res.status).toBeGreaterThanOrEqual(300);
    expect(res.status).toBeLessThan(400);
    const loc = locationOf(res);
    expect(loc.origin + loc.pathname.replace(/\/$/, "")).toBe(`${ORIGIN}${AUTHORIZE}`);
    expect(loc.searchParams.getAll("prompt")).toEqual(["consent"]);
    expect(loc.searchParams.get("code")).toBeNull();
    expect(loc.searchParams.get("client_id")).toBe("cli_x");
    expect(loc.searchParams.get("redirect_uri")).toBe("https://evil.example/cb");
    expect(loc.href).not.toContain("evil.example/cb?");
  });

  it("trailing-slash authorize without prompt is forced the same way", async () => {
    const res = await proxy(request(`${ORIGIN}${AUTHORIZE}/?response_type=code&client_id=c`));
    const loc = locationOf(res);
    expect(loc.searchParams.getAll("prompt")).toEqual(["consent"]);
    expect(loc.searchParams.get("code")).toBeNull();
  });

  it("duplicate prompt=consent&prompt=none collapses to a single consent (set, never append)", async () => {
    const res = await proxy(
      request(authorizeUrl("?prompt=consent&prompt=none&response_type=code")),
    );
    const loc = locationOf(res);
    expect(loc.searchParams.getAll("prompt")).toEqual(["consent"]);
    expect(loc.searchParams.get("code")).toBeNull();
  });

  it("already-single prompt=consent is not redirected (lets the plugin reach consentPage)", async () => {
    const res = await proxy(
      request(authorizeUrl("?prompt=consent&client_id=c&redirect_uri=https://cli.example/cb")),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("middleware alias behaves identically on a missing-prompt authorize", async () => {
    const res = await middleware(request(authorizeUrl("?response_type=code")));
    expect(locationOf(res).searchParams.getAll("prompt")).toEqual(["consent"]);
  });

  it("MCP_DISABLED 503s authorize before a code can be issued", async () => {
    const prev = process.env.MCP_DISABLED;
    process.env.MCP_DISABLED = "1";
    try {
      const res = await proxy(request(authorizeUrl("?prompt=consent&response_type=code")));
      expect(res.status).toBe(503);
      expect(res.headers.get("location")).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.MCP_DISABLED;
      else process.env.MCP_DISABLED = prev;
    }
  });

  it("DCR register is rate-limited per IP (11th POST is 429)", async () => {
    const url = `${ORIGIN}/api/auth/oauth2/register`;
    const init = {
      method: "POST",
      headers: { "x-real-ip": "203.0.113.77", "content-type": "application/json" },
    } as const;
    let last: Response | null = null;
    for (let i = 0; i < 11; i++) {
      last = await proxy(request(url, init));
    }
    expect(last?.status).toBe(429);
  });
});
