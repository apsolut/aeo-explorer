// @vitest-environment node
import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import { EMAIL_TEMPLATES, type EmailTemplateName } from "./registry";

const FIXTURES: {
  [N in EmailTemplateName]: Parameters<(typeof EMAIL_TEMPLATES)[N]["subject"]>[0];
} = {
  welcome: {
    name: "Ada",
    workspaceName: "Ada's workspace",
    appUrl: "http://localhost:3000",
  },
  "org-invitation": {
    inviterName: "Ada",
    organizationName: "Acme",
    inviteUrl: "http://localhost:3000/auth/accept-invite?invitationId=inv_1&email=g%40x.com",
  },
  "data-export": {
    organizationName: "Acme",
    downloadUrl: "https://r2.example.com/org/org_1/exports/2026-06-13.zip?X-Amz-Signature=sig",
    expiresInDays: 7,
  },
  "confirm-action": {
    headline: "Delete the Acme workspace",
    detail: "Acme and all of its data will be permanently deleted.",
    confirmUrl: "http://localhost:3000/confirm/tok_abc",
    expiresInMinutes: 20,
  },
  "deletion-scheduled": {
    organizationName: "Acme",
    deleteAfter: "July 13, 2026",
    cancelUrl: "http://localhost:3000/app/acme/settings/general",
  },
  "account-deletion-scheduled": {
    deleteAfter: "July 13, 2026",
    cancelUrl: "http://localhost:3000/app",
  },
  "visibility-dropped": {
    organizationName: "Acme",
    prompt: "What is the best project management software?",
    previousVisibility: 60,
    currentVisibility: 20,
    queryUrl: "http://localhost:3000/app/acme/monitor/q_1",
  },
};

const EXPECT_IN_HTML: Record<EmailTemplateName, string[]> = {
  welcome: ["Welcome, Ada", "Ada&#x27;s workspace", "http://localhost:3000"],
  "org-invitation": ["Join Acme", "Accept invitation", "invitationId=inv_1"],
  "data-export": ["data export is ready", "Download export", "expires in 7 days"],
  "confirm-action": ["Confirm this action", "Confirm and proceed", "expires in 20 minutes"],
  "deletion-scheduled": ["scheduled for deletion", "Cancel deletion", "July 13, 2026"],
  "account-deletion-scheduled": [
    "Account scheduled for deletion",
    "Keep my account",
    "July 13, 2026",
  ],
  // react-email splits adjacent JSX expressions with comment nodes (60<!-- -->%),
  // so needles must be contiguous strings in the output.
  "visibility-dropped": ["Visibility dropped to 20%", "down from", "See what changed"],
};

describe("transport selection (local console vs deployed resend)", () => {
  it("dev/test always use the console, with or without a key", async () => {
    const { transportMode } = await import("./send");
    expect(transportMode("development", false)).toBe("console");
    expect(transportMode("development", true)).toBe("console");
    expect(transportMode("test", false)).toBe("console");
  });

  it("production uses resend with a key and REFUSES without one (no tokens in logs)", async () => {
    const { transportMode } = await import("./send");
    expect(transportMode("production", true)).toBe("resend");
    expect(transportMode("production", false)).toBe("misconfigured");
  });
});

describe("email template registry (phase 5)", () => {
  for (const name of Object.keys(EMAIL_TEMPLATES) as EmailTemplateName[]) {
    it(`renders ${name} with subject and key content`, async () => {
      const entry = EMAIL_TEMPLATES[name];
      // biome-ignore lint/suspicious/noExplicitAny: fixture map is exactly typed above; the loop erases the per-key link
      const props = FIXTURES[name] as any;
      const subject = entry.subject(props);
      expect(subject.length).toBeGreaterThan(5);
      const html = await render(entry.component(props));
      for (const needle of EXPECT_IN_HTML[name]) {
        expect(html).toContain(needle);
      }
      const text = await render(entry.component(props), { plainText: true });
      expect(text.length).toBeGreaterThan(20);
    });
  }
});
