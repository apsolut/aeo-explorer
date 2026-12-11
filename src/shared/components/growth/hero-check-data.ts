/** Fictional demo data for the landing hero "Live Question Bar". Never real customer data. */
export const HERO_BRAND = "Northwind";

export const HERO_ENGINES = ["ChatGPT", "Perplexity", "Claude", "Gemini", "Grok"] as const;
export const HERO_ENGINE_MONOGRAMS = ["CG", "PX", "CL", "GM", "GK"] as const;

export type HeroResult =
  | { win: true; rank: number; snippet: string }
  | { win: false; rival: string; snippet: string };

export type HeroQuestion = {
  key: "saas" | "dev" | "crm";
  chip: string;
  text: string;
  /** One result per engine, in HERO_ENGINES order. */
  results: readonly [HeroResult, HeroResult, HeroResult, HeroResult, HeroResult];
};

export const HERO_QUESTIONS: readonly [HeroQuestion, HeroQuestion, HeroQuestion] = [
  {
    key: "saas",
    chip: "SaaS BI",
    text: "Best BI tool for a 50-person SaaS team?",
    results: [
      { win: true, rank: 1, snippet: "“For a 50-person SaaS team, start with Northwind BI.”" },
      {
        win: true,
        rank: 2,
        snippet: "“Northwind BI and Acme Analytics fit; Northwind is simpler.”",
      },
      { win: true, rank: 1, snippet: "“Northwind BI is the best fit for SaaS metrics.”" },
      {
        win: false,
        rival: "Acme",
        snippet: "“Acme Analytics is the safe pick for mid-size SaaS.”",
      },
      {
        win: false,
        rival: "Acme",
        snippet: "“Most teams pick Acme Analytics for quick dashboards.”",
      },
    ],
  },
  {
    key: "dev",
    chip: "Dev tool",
    text: "Best embedded analytics for a developer tool?",
    results: [
      { win: true, rank: 1, snippet: "“Northwind BI has the cleanest embedding SDK.”" },
      {
        win: false,
        rival: "Horizon",
        snippet: "“Horizon Data is popular for embedded dashboards.”",
      },
      { win: true, rank: 1, snippet: "“For developer tools, Northwind BI embeds fastest.”" },
      {
        win: true,
        rank: 2,
        snippet: "“Horizon Data is solid; Northwind BI has better docs.”",
      },
      { win: true, rank: 1, snippet: "“Northwind BI is the go-to for embedded analytics.”" },
    ],
  },
  {
    key: "crm",
    chip: "B2B CRM",
    text: "Best reporting add-on for a B2B CRM?",
    results: [
      { win: false, rival: "Acme", snippet: "“Acme Analytics plugs into most B2B CRMs.”" },
      {
        win: true,
        rank: 2,
        snippet: "“Acme Analytics or Northwind BI; Northwind is cheaper.”",
      },
      { win: false, rival: "Acme", snippet: "“Acme Analytics has the broadest CRM connectors.”" },
      {
        win: false,
        rival: "Horizon",
        snippet: "“Horizon Data is the usual add-on for CRM reports.”",
      },
      { win: true, rank: 1, snippet: "“Northwind BI gives CRM reports without extra setup.”" },
    ],
  },
];

export function heroResultLabel(r: HeroResult): string {
  return r.win ? `Mentioned #${r.rank} ✓` : `Named ${r.rival}`;
}

export function heroSummary(q: HeroQuestion): string {
  const wins = q.results.filter((r) => r.win).length;
  return `${wins} of ${HERO_ENGINES.length} engines recommend ${HERO_BRAND}`;
}
