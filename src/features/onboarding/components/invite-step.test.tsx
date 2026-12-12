import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { InviteStep } from "./invite-step";

describe("InviteStep final-screen actions", () => {
  it("never puts all three buttons in one row", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(<InviteStep pending={false} onBack={vi.fn()} onFinish={vi.fn()} />);
    });

    const finish = host.querySelector<HTMLElement>('[data-testid="onboarding-finish"]');
    const skip = host.querySelector<HTMLElement>('[data-testid="onboarding-skip-invites"]');
    const back = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Back"),
    );
    expect(finish && skip && back).toBeTruthy();

    // The primary action is full width and sits alone in its row (a column stack).
    expect(finish?.className).toContain("w-full");
    const actions = host.querySelector('[data-testid="onboarding-actions"]');
    expect(actions?.className).toContain("flex-col");

    // Back + Skip share a separate wrapping row; the primary is not in it.
    const secondaryRow = skip?.parentElement;
    expect(secondaryRow).toBe(back?.parentElement);
    expect(secondaryRow?.className).toContain("flex-wrap");
    expect(secondaryRow?.contains(finish as Node)).toBe(false);

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
