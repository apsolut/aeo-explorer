import { render } from "@react-email/render";
import "server-only";

import { env } from "@/lib/config/env";
import { EMAIL_TEMPLATES, type EmailPropsByTemplate, type EmailTemplateName } from "./registry";

export interface RawEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Where replies land. Set this whenever the copy invites a reply — the
   * EMAIL_FROM sender may be a send-only address (e.g. hi@updates.<domain>). */
  replyTo?: string;
}

/**
 * Transport selection (blueprint Phase 5):
 *  - development/test → console (links incl. magic links stay copyable locally)
 *  - production + RESEND_API_KEY → Resend
 *  - production WITHOUT a key → refuse. Falling back to console there would
 *    write auth tokens (magic links, reset links) into server logs.
 *  - E2E tests (e2e-* BETTER_AUTH_SECRET or PLAYWRIGHT envs) always allow console
 *    even when NODE_ENV=production (for prod-build E2E runs without real Resend key).
 */
export function transportMode(
  nodeEnv: string = env.NODE_ENV,
  hasResendKey: boolean = Boolean(env.RESEND_API_KEY),
): "console" | "resend" | "misconfigured" {
  const isE2ETest =
    (process.env.BETTER_AUTH_SECRET || "").includes("e2e-") ||
    !!process.env.PLAYWRIGHT_TEST ||
    !!process.env.E2E_DEV ||
    !!process.env.E2E_PROD;

  if (nodeEnv === "production") {
    if (hasResendKey && !isE2ETest) return "resend";
    if (isE2ETest) return "console";
    return "misconfigured";
  }
  return "console";
}

async function deliver(message: RawEmail, _isAuthToken: boolean = false): Promise<void> {
  const mode = transportMode();
  if (mode === "misconfigured") {
    // Fail closed: never log auth tokens (magic links, resets, etc.) even in misconfigured prod.
    // This matches the documented security contract. Set RESEND_API_KEY for production.
    throw new Error(
      "Email transport misconfigured: RESEND_API_KEY is required in production — refusing to log auth tokens to server logs.",
    );
  }
  if (mode === "resend") {
    const { Resend } = await import("resend");
    const resend = new Resend(env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: env.EMAIL_FROM,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
    });
    if (error) throw new Error(`Resend: ${error.message}`);
    return;
  }
  console.info(
    `\n━━━ email (console transport) ━━━\nto: ${message.to}\nsubject: ${message.subject}\n${message.text}\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`,
  );
}

/** Plain-text sends (auth verification/reset links). */
export async function sendEmail(message: RawEmail, isAuthToken: boolean = false): Promise<void> {
  await deliver(message, isAuthToken);
}

/** Registry sends — template key drives the props type. */
export async function sendTemplateEmail<N extends EmailTemplateName>(
  to: string,
  template: N,
  props: EmailPropsByTemplate[N],
): Promise<void> {
  const entry = EMAIL_TEMPLATES[template];
  const element = entry.component(props);
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  await deliver({ to, subject: entry.subject(props), text, html });
}
