import type { Metadata } from "next";
import { legalOperator } from "@/lib/legal/operator";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms" };

/**
 * Beta Terms of Service — drafted and adversarially reviewed by the beta-terms
 * workflow (2026-08-12), NOT legal advice. Covers ONLY the free public beta.
 * The software itself is MIT-licensed (see the repository LICENSE).
 *
 * OWNER ACTIONS (from the review): add a terms-acceptance notice at sign-up
 * referencing this page; have a German Rechtsanwalt sanity-check §8
 * (liability) and §11 before the beta ends.
 */
export default function TermsPage() {
  return (
    <>
      <h1>Terms of Service</h1>
      <p>
        <em>Effective: 12 August 2026 · Public beta</em>
      </p>

      <h2>1. Who provides the service</h2>
      <p>
        AEO Explorer (www.aeo-explorer.de) is provided by {legalOperator.name},{" "}
        {legalOperator.street}, {legalOperator.cityPostalCode}, {legalOperator.country} — a natural
        person, not a company. Contact:{" "}
        <a href={`mailto:${legalOperator.email}`}>{legalOperator.email}</a>. See the{" "}
        <Link href="/legal/imprint">Impressum</Link> and the{" "}
        <Link href="/legal/privacy">Privacy Policy</Link>.
      </p>

      <h2>2. Beta status and scope</h2>
      <p>
        AEO Explorer is a <strong>free public beta</strong>. These terms cover only the hosted beta.
        The source code is separately available under the MIT license. Features and the beta itself
        can change or end (Section 7).
      </p>

      <h2>3. Your account</h2>
      <p>
        You need an account to use the service. Keep your access to it secure and give us accurate
        contact details. Every account also gets <strong>read-only</strong> access to a shared
        showcase workspace for demonstration — you cannot run scans there and must not attempt to.
      </p>

      <h2>4. Your content</h2>
      <p>
        Workspaces, tracked prompts, competitor lists, notes, and chat threads you create are{" "}
        <strong>yours</strong>. You can export your data in-app at any time. Deletion (30-day grace
        period, plus an immediate option) works as described in the{" "}
        <Link href="/legal/privacy">Privacy Policy</Link>.
      </p>

      <h2>5. BYOK and AI costs</h2>
      <p>
        You connect your <strong>own</strong> API keys (OpenRouter, OpenAI, Anthropic, Google,
        Perplexity, xAI). All usage runs under your own agreements with those providers, and any
        costs they charge are yours. We never resell tokens or bill you for AI usage.
      </p>

      <h2>6. Acceptable use</h2>
      <p>
        Do not: submit unlawful content in prompts; attempt to access other users&apos; workspaces;
        abuse or circumvent rate limits or spend gates; scrape or resell the service; or submit
        other people&apos;s personal data without a legal basis.
      </p>

      <h2>7. Availability and changes</h2>
      <p>
        This is a beta, provided{" "}
        <strong>&ldquo;as is&rdquo; within the limits of German law</strong>. There is no
        availability commitment; rate limits and daily AI budgets may block actions, and kill
        switches may pause AI features. Export your data regularly to guard against data loss. If
        the beta ends or the service is discontinued, we will give reasonable notice.
      </p>

      <h2>8. Liability</h2>
      <p>
        AEO Explorer is free of charge (<em>unentgeltlich</em>). We are liable without limitation
        for damage caused by intent (<em>Vorsatz</em>) or gross negligence (
        <em>grobe Fahrlässigkeit</em>), for injury to life, body, or health — including simple
        negligence — and under the Product Liability Act (<em>Produkthaftungsgesetz</em>). If we
        negligently breach an essential obligation of these terms (<em>Kardinalpflicht</em>), our
        liability is limited to the foreseeable damage typical for a service like this. Otherwise,
        liability for simple negligence is excluded.
      </p>

      <h2>9. Termination</h2>
      <p>
        You may delete your account at any time. We may suspend or terminate accounts that violate
        these terms or abuse the beta, and may end the beta with reasonable notice.
      </p>

      <h2>10. Changes to these terms</h2>
      <p>
        We may change these terms with reasonable advance notice in the product; material changes
        will be announced separately. The notice will state when the change takes effect and will
        point out that continuing to use the service after that date counts as acceptance. If you
        disagree, you can delete your account at any time before then.
      </p>

      <h2>11. Governing law</h2>
      <p>
        German law applies. If you use the service as a consumer, the mandatory consumer protections
        of the country of your habitual residence remain unaffected.
      </p>
    </>
  );
}
