import { describe, expect, it } from "vitest";
import { LEGAL_PLACEHOLDERS, legalOperator, websiteLabel } from "./operator";

describe("legal operator details", () => {
  it("falls back to neutral placeholders when no NEXT_PUBLIC_LEGAL_* vars are set", () => {
    expect(legalOperator.name).toBe(LEGAL_PLACEHOLDERS.operatorName);
    expect(legalOperator.street).toBe(LEGAL_PLACEHOLDERS.street);
    expect(legalOperator.cityPostalCode).toBe(LEGAL_PLACEHOLDERS.cityPostalCode);
    expect(legalOperator.country).toBe(LEGAL_PLACEHOLDERS.country);
    expect(legalOperator.email).toBe(LEGAL_PLACEHOLDERS.email);
    expect(legalOperator.phone).toBeUndefined();
    expect(legalOperator.website).toBeUndefined();
  });

  it("labels a website without protocol or trailing slash", () => {
    expect(websiteLabel("https://example.com/")).toBe("example.com");
  });
});
