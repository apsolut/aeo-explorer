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

/** Engine order used by the landing engines strip (left to right). */
export const SWEEP_ORDER = ["Perplexity", "Grok", "ChatGPT", "Claude", "Gemini"] as const;

/** Landing "Buyer questions" preview rows, with a fictional sample AI answer per question. */
export const PREVIEW_QUESTION_ROWS = [
  {
    q: "Best BI tool for a 50-person SaaS team?",
    level: 4 as const,
    intent: "Comparison" as const,
    mentioned: 68,
    trend: [3, 4, 3, 5, 6, 5, 7],
    engines: ["Perplexity", "ChatGPT", "Claude"],
    excerpt:
      "For a team of about 50, Northwind Analytics and Lumen Metrics come up most often, with Northwind praised for fast setup.",
  },
  {
    q: "Affordable dashboards for finance teams",
    level: 3 as const,
    intent: "Buying" as const,
    mentioned: 44,
    trend: [4, 5, 4, 6, 7, 6, 8],
    engines: ["Perplexity", "Gemini"],
    excerpt:
      "Budget-friendly options include BrightPath BI and Northwind Analytics, which offers a lower-cost starter plan for finance teams.",
  },
  {
    q: "Alternatives to spreadsheet reporting",
    level: 2 as const,
    intent: "Alternatives" as const,
    mentioned: 22,
    trend: [5, 6, 5, 7, 8, 7, 9],
    engines: ["ChatGPT"],
    excerpt:
      "Common picks are Lumen Metrics and Quarry Data; Northwind Analytics is mentioned as a lighter option for small teams.",
  },
  {
    q: "Which dashboard tool has the best AI features?",
    level: 5 as const,
    intent: "Research" as const,
    mentioned: 86,
    trend: [6, 7, 6, 8, 9, 8, 10],
    engines: ["Perplexity", "ChatGPT", "Claude", "Gemini"],
    excerpt:
      "Northwind Analytics leads here, with its AI answer summaries named as the standout feature ahead of Lumen Metrics.",
  },
];
