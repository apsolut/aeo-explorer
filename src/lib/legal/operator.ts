import { env } from "@/lib/config/env";

/**
 * Operator details shown on the legal pages (imprint, privacy, terms).
 *
 * Nothing personal is hardcoded: every value comes from an optional
 * NEXT_PUBLIC_LEGAL_* variable. When a variable is unset, a neutral placeholder
 * is shown so a fresh clone or a self-hosted copy never publishes someone
 * else's details. A live deployment must set these (see README).
 */
export const LEGAL_PLACEHOLDERS = {
  operatorName: "[Operator Name]",
  street: "[Street Address]",
  cityPostalCode: "[City, Postal Code]",
  country: "[Country]",
  email: "legal@example.com",
} as const;

const pick = (value: string | undefined, fallback: string) => value?.trim() || fallback;

export type LegalOperator = {
  name: string;
  street: string;
  cityPostalCode: string;
  country: string;
  email: string;
  /** Optional; the phone line is hidden when unset. */
  phone?: string;
  /** Optional; the "more about the operator" line is hidden when unset. */
  website?: string;
};

export const legalOperator: LegalOperator = {
  name: pick(env.NEXT_PUBLIC_LEGAL_OPERATOR_NAME, LEGAL_PLACEHOLDERS.operatorName),
  street: pick(env.NEXT_PUBLIC_LEGAL_STREET, LEGAL_PLACEHOLDERS.street),
  cityPostalCode: pick(env.NEXT_PUBLIC_LEGAL_CITY_POSTAL_CODE, LEGAL_PLACEHOLDERS.cityPostalCode),
  country: pick(env.NEXT_PUBLIC_LEGAL_COUNTRY, LEGAL_PLACEHOLDERS.country),
  email: pick(env.NEXT_PUBLIC_LEGAL_EMAIL, LEGAL_PLACEHOLDERS.email),
  phone: env.NEXT_PUBLIC_LEGAL_PHONE?.trim() || undefined,
  website: env.NEXT_PUBLIC_LEGAL_WEBSITE?.trim() || undefined,
};

/** Label shown for the optional website link (protocol stripped). */
export function websiteLabel(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}
