import type { Metadata } from "next";
import { legalOperator, websiteLabel } from "@/lib/legal/operator";

export const metadata: Metadata = { title: "Imprint" };

/**
 * Impressum per §5 DDG + §18 Abs. 2 MStV — drafted and adversarially reviewed
 * by the legal-pages workflow (2026-08-12), NOT legal advice.
 *
 * OWNER ACTIONS BEFORE COMMERCIAL LAUNCH (from the review):
 *  - Add a second fast contact channel (a contact form suffices, no phone
 *    needed) per §5 Abs. 1 Nr. 2 DDG / ECJ C-298/07, and reference it here.
 *  - If a VAT ID (§27a UStG) is ever issued, list it.
 * Operator details come from NEXT_PUBLIC_LEGAL_* env vars (neutral placeholders when unset).
 */
export default function ImprintPage() {
  return (
    <>
      <h1>Legal Notice (Impressum)</h1>
      <p>
        Information required under §5 of the German Digital Services Act (Digitale-Dienste-Gesetz,
        §5 DDG, formerly §5 TMG).
      </p>

      <h2>Service Provider (Diensteanbieter)</h2>
      <p>
        AEO Explorer (www.aeo-explorer.de) is operated by a single natural person:
        <br />
        <strong>{legalOperator.name}</strong>
        <br />
        {legalOperator.street}
        <br />
        {legalOperator.cityPostalCode}, {legalOperator.country}
      </p>
      {legalOperator.website ? (
        <p>
          More about the operator:{" "}
          <a href={legalOperator.website} rel="me">
            {websiteLabel(legalOperator.website)}
          </a>
        </p>
      ) : null}

      <h2>Contact</h2>
      <p>
        Email: <a href={`mailto:${legalOperator.email}`}>{legalOperator.email}</a>
      </p>
      {legalOperator.phone ? (
        <p>
          Phone: <a href={`tel:${legalOperator.phone}`}>{legalOperator.phone}</a>
        </p>
      ) : null}

      <h2>Responsible for Content</h2>
      <p>
        Responsible for editorial content within the meaning of §18 Abs. 2 of the German State Media
        Treaty (Medienstaatsvertrag, MStV): {legalOperator.name}, address as above.
      </p>

      <h2>Legal Form and Registration</h2>
      <p>
        AEO Explorer is run by a sole natural person (Einzelperson). There is no legal entity behind
        it and no entry in a commercial register (Handelsregister).
      </p>

      <h2>VAT ID (Umsatzsteuer-Identifikationsnummer)</h2>
      <p>A VAT ID pursuant to §27a UStG will be listed here if and when one is issued.</p>

      <h2>Consumer Dispute Resolution</h2>
      <p>
        The operator is not obliged to participate in dispute resolution proceedings before a
        consumer arbitration board (Verbraucherschlichtungsstelle) under §§36, 37 VSBG, and does not
        participate voluntarily.
      </p>

      <h2>Scope</h2>
      <p>
        AEO Explorer is currently in public beta and is free and open source (MIT). This notice is
        provided because the service is operated with commercial intent (geschäftsmäßig). How your
        data is handled is described in the{" "}
        <a href="/legal/privacy">Privacy Policy (Datenschutzerklärung)</a>.
      </p>
    </>
  );
}
