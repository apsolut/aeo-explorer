import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const loadUserOauthClients = vi.hoisted(() => vi.fn());
vi.mock("@/lib/tenancy", () => ({
  getAppContext: vi.fn(async () => ({
    user: { id: "user-1", email: "a@b.c", name: "A" },
    org: { id: "org-1", slug: "vibe-engineering" },
    member: { id: "m1", role: "member" },
  })),
}));
vi.mock("@/lib/config/env", () => ({
  env: { BETTER_AUTH_URL: "https://example.test", NEXT_PUBLIC_APP_URL: undefined },
}));
vi.mock("@/lib/auth/oauth-grants", () => ({ loadUserOauthClients }));
vi.mock("@/features/settings/actions", () => ({
  revokeOauthClient: vi.fn(),
  revokeAllOauthClients: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import AgentsSettingsPage from "./page";

async function renderPage() {
  const element = await AgentsSettingsPage({
    params: Promise.resolve({ orgSlug: "vibe-engineering" }),
  });
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(element);
  });
  return {
    host,
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

afterEach(() => vi.clearAllMocks());

/**
 * Regression for "Minified React error #441" on /app/[org]/settings/agents:
 * the grant lookup throws on an unmigrated database, and an uncaught throw in
 * a Server Component is what the browser reports as #441.
 */
describe("Connected apps page", () => {
  it("still renders the setup snippets and a notice when the grant lookup fails", async () => {
    loadUserOauthClients.mockResolvedValue({ ok: false });
    const { host, unmount } = await renderPage();
    expect(host.textContent).toContain("https://example.test/api/mcp");
    expect(host.querySelector('[data-testid="connected-agents-unavailable"]')).not.toBeNull();
    await unmount();
  });

  it("lists connected agents when the lookup works", async () => {
    loadUserOauthClients.mockResolvedValue({
      ok: true,
      clients: [
        { clientId: "c1", name: "Claude", scopes: "openid", consentedAt: null, tokenCount: 1 },
      ],
    });
    const { host, unmount } = await renderPage();
    expect(host.textContent).toContain("Claude");
    expect(host.querySelector('[data-testid="connected-agents-unavailable"]')).toBeNull();
    await unmount();
  });
});
