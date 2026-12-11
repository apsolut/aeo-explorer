/** Fictional showcase data (Northwind Analytics). Never real customer data. */
export const PREVIEW = {
  brand: "Northwind Analytics",
  share: 31,
  shareDelta: 6,
  shareTrend: [18, 19, 21, 20, 23, 24, 23, 26, 27, 29, 28, 31],
  engines: [
    { name: "Perplexity", value: 81 },
    { name: "ChatGPT", value: 74 },
    { name: "Gemini", value: 58 },
    { name: "Claude", value: 52 },
    { name: "Grok", value: 31 },
  ],
  questions: [
    {
      q: "Best BI tool for a 50-person SaaS team?",
      level: 4 as const,
      intent: "Comparison" as const,
    },
    { q: "Affordable dashboards for finance teams", level: 3 as const, intent: "Buying" as const },
    {
      q: "Alternatives to spreadsheet reporting",
      level: 2 as const,
      intent: "Alternatives" as const,
    },
  ],
  rivals: [
    { name: "Northwind Analytics", share: 31, you: true },
    { name: "Lumen Metrics", share: 24, you: false },
    { name: "BrightPath BI", share: 18, you: false },
    { name: "Quarry Data", share: 12, you: false },
  ],
};
