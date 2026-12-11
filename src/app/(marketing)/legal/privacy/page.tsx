import type { Metadata } from "next";
import { legalOperator, websiteLabel } from "@/lib/legal/operator";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy" };

/**
 * GDPR privacy policy — drafted and adversarially reviewed by the legal-pages
 * workflow (2026-08-12), NOT legal advice. Every claim below maps to what the
 * codebase actually does; keep it that way when features change.
 *
 * OWNER ACTIONS (from the review): set the effective date at commercial
 * launch; periodically verify each provider's published DPA/SCC/DPF commitments (the
 * transfers section relies on them); keep /legal/subprocessors current.
 * Controller details come from NEXT_PUBLIC_LEGAL_* env vars (neutral placeholders when unset).
 */
export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy Policy</h1>

      <h2>Controller</h2>
      <p>
        The controller under Art. 4(7) GDPR is:
        <br />
        <strong>{legalOperator.name}</strong> (solo operator, no legal entity)
        <br />
        {legalOperator.street}, {legalOperator.cityPostalCode}, {legalOperator.country}
        <br />
        Email: <a href={`mailto:${legalOperator.email}`}>{legalOperator.email}</a>
      </p>
      {legalOperator.phone ? (
        <p>
          Phone: <a href={`tel:${legalOperator.phone}`}>{legalOperator.phone}</a>
        </p>
      ) : null}
      {legalOperator.website ? (
        <p>
          Web:{" "}
          <a href={legalOperator.website} rel="me">
            {websiteLabel(legalOperator.website)}
          </a>
        </p>
      ) : null}
      <p>
        No Data Protection Officer is appointed; as a solo operator, none is required (Art. 37 GDPR,
        §38 BDSG).
      </p>

      <h2>What we process and why</h2>
      <ul>
        <li>
          <strong>Account data</strong> — name and email for passwordless magic-link sign-in. Legal
          basis: Art. 6(1)(b) GDPR (contract).
        </li>
        <li>
          <strong>Session cookie</strong> — keeps you signed in. Art. 6(1)(b).
        </li>
        <li>
          <strong>Technical access data</strong> — when you load the site, our hosting provider
          (Vercel) processes the data technically required to deliver pages, including your IP
          address. Art. 6(1)(f) (legitimate interest in operating and securing the site).
        </li>
        <li>
          <strong>Workspace content</strong> — tracked prompts, competitor names, chat threads,
          notes. Art. 6(1)(b).
        </li>
        <li>
          <strong>AI engine answers</strong> — stored verbatim with provenance so your visibility
          history stays auditable. Art. 6(1)(b).
        </li>
        <li>
          <strong>Usage metering</strong> — tokens and cost per workspace, to enforce limits and
          show you spend. Art. 6(1)(b) and 6(1)(f) (abuse prevention). You can object to the Art.
          6(1)(f) processing (Art. 21).
        </li>
        <li>
          <strong>Your AI provider API keys</strong> — encrypted at rest (AES-256-GCM), decrypted
          server-side only, never sent to your browser. Art. 6(1)(b); security measures per Art. 32.
        </li>
      </ul>
      <p>We run no analytics, no tracking, no ads.</p>

      <h2>Cookies</h2>
      <p>
        One strictly necessary session cookie. Because it is required to provide the service you
        requested, no consent banner is needed (§25 Abs. 2 Nr. 2 TDDDG). Nothing else is set.
      </p>

      <h2>AI providers (bring your own key)</h2>
      <p>
        When you run a scan or use chat, your prompts — including any workspace content they contain
        — are sent to the AI provider <strong>you selected</strong>: OpenRouter, OpenAI, Anthropic,
        Google, Perplexity, or xAI. By default this happens with <strong>your own API key</strong>,
        i.e. under <strong>your own agreement</strong> with that provider. The provider processes
        that data under its own privacy policy and terms, including any retention or training
        practices, and is not acting as our processor — please review the policy of the provider you
        use.
      </p>
      <p>
        The read-only showcase workspace is the exception: it runs on the operator&apos;s keys.
        Legal basis for that processing: Art. 6(1)(f) (legitimate interest in demonstrating the
        product).
      </p>

      <h2>Service providers (processors)</h2>
      <p>
        We use the following processors to run the service: Vercel (hosting and functions), Turso
        (database), Upstash (Redis, rate limiting), Resend (transactional email), and Cloudflare R2
        (report exports). The current list lives at{" "}
        <Link href="/legal/subprocessors">/legal/subprocessors</Link>.
      </p>

      <h2>International transfers</h2>
      <p>
        Some of these providers process data in the United States. Their published data-processing
        terms state that such transfers rely on EU Standard Contractual Clauses (Art. 46(2)(c) GDPR)
        and/or certification under the EU–US Data Privacy Framework (adequacy decision, Art. 45
        GDPR). We rely on those published commitments; we have not independently audited them.
      </p>
      <p>
        When you use your own API key with an AI provider, any international transfer happens under
        your own agreement with that provider, not under safeguards we put in place.
      </p>

      <h2>Retention and deletion</h2>
      <p>
        Deleting your account or a workspace schedules erasure with a{" "}
        <strong>30-day recoverable grace period</strong>, which you can cancel; after the grace
        period the data is erased. An <strong>immediate erasure</strong> option is available and
        confirmed via a link emailed to you. You can export your data in-app at any time.
      </p>

      <h2>Your rights</h2>
      <p>
        You have the rights of access, rectification, erasure, restriction, data portability, and
        objection (Art. 15–21 GDPR). Where processing is based on consent, you can withdraw it at
        any time without affecting the lawfulness of processing before the withdrawal (Art. 7(3)).
        Contact <a href={`mailto:${legalOperator.email}`}>{legalOperator.email}</a>.
      </p>
      <p>
        You may also lodge a complaint with a supervisory authority (Art. 77 GDPR) — in the EU
        member state of your habitual residence, your place of work, or the place of the alleged
        infringement.
      </p>

      <h2>Automated decision-making</h2>
      <p>
        We do not use automated decision-making or profiling within the meaning of Art. 22 GDPR.
      </p>

      <h2>Changes</h2>
      <p>
        We will update this page when our processing changes and note the effective date below.
        Material changes to how your data is used will be announced in the product.
      </p>
      <p>
        <em>Effective date: set at commercial launch (public beta since August 2026).</em>
      </p>
    </>
  );
}
