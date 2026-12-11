import { describe, expect, it } from "vitest";

import { csvCell, exportFilename, toCsv } from "./csv";

describe("csvCell", () => {
  it("passes plain values through", () => {
    expect(csvCell("acme")).toBe("acme");
    expect(csvCell(42)).toBe("42");
  });

  it("renders null and undefined as empty", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("quotes and doubles embedded quotes", () => {
    expect(csvCell('He said "hi", loudly')).toBe('"He said ""hi"", loudly"');
  });

  it("neutralises formula-leading characters in text", () => {
    // A snippet starting with these is executed on open by Excel/Sheets.
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(csvCell("-2+3")).toBe("'-2+3");
    expect(csvCell("@import")).toBe("'@import");
  });

  it("leaves real numbers numeric, including negatives", () => {
    // Guarding these would make every negative delta sort as text in Excel.
    expect(csvCell(-224)).toBe("-224");
    expect(csvCell(0)).toBe("0");
    expect(csvCell(17)).toBe("17");
    expect(csvCell(true)).toBe("true");
  });

  it("quotes a neutralised cell that also contains a comma", () => {
    expect(csvCell("=cmd,payload")).toBe('"\'=cmd,payload"');
  });

  it("serialises dates as ISO", () => {
    expect(csvCell(new Date("2026-08-01T10:00:00.000Z"))).toBe("2026-08-01T10:00:00.000Z");
  });
});

describe("toCsv", () => {
  it("writes a header row and CRLF line endings", () => {
    const csv = toCsv([{ brand: "Acme", mentions: 3 }]);
    expect(csv).toBe("brand,mentions\r\nAcme,3\r\n");
  });

  it("honours an explicit column order", () => {
    const csv = toCsv([{ b: 2, a: 1 }], ["a", "b"]);
    expect(csv).toBe("a,b\r\n1,2\r\n");
  });

  it("still emits headers when there are no rows", () => {
    expect(toCsv([], ["a", "b"])).toBe("a,b\r\n");
  });

  it("returns empty string with neither rows nor headers", () => {
    expect(toCsv([])).toBe("");
  });
});

describe("exportFilename", () => {
  const NOW = new Date("2026-08-12T09:00:00Z");

  it("builds a safe, dated filename", () => {
    expect(exportFilename("brands", "acme-inc", "30d", NOW)).toBe(
      "acme-inc-brands-30d-2026-08-12.csv",
    );
  });

  it("strips unsafe characters", () => {
    expect(exportFilename("brands", "ac/me co", "30d", NOW)).toBe(
      "ac-me-co-brands-30d-2026-08-12.csv",
    );
  });
});

describe("withBom", () => {
  it("prefixes the UTF-8 BOM exactly once", async () => {
    const { withBom } = await import("./csv");
    const out = withBom("a,b\r\n");
    expect(out.charCodeAt(0)).toBe(0xfeff);
    expect(out.slice(1)).toBe("a,b\r\n");
  });
});
