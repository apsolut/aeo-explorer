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

/** Engine order used by the landing "Run check" sweep and the engines strip (left to right). */
export const SWEEP_ORDER = ["Perplexity", "Grok", "ChatGPT", "Claude", "Gemini"] as const;
export type PreviewEngine = (typeof SWEEP_ORDER)[number];

export type PreviewBrandBar = { name: string; value: number; you?: boolean };

/**
 * Per-engine fictional views for the interactive hero preview tabs. `visibility` is the
 * share of that engine's answers that mention Northwind Analytics; `rivals` is the share of
 * voice between Northwind and its fictional rivals inside that engine's answers.
 */
export const PREVIEW_BY_ENGINE: Record<
  PreviewEngine,
  { visibility: number; delta: number; trend: number[]; rivals: PreviewBrandBar[] }
> = {
  Perplexity: {
    visibility: 81,
    delta: 7,
    trend: [58, 60, 63, 62, 66, 69, 68, 72, 74, 77, 79, 81],
    rivals: [
      { name: "Northwind Analytics", value: 38, you: true },
      { name: "Lumen Metrics", value: 26 },
      { name: "BrightPath BI", value: 19 },
      { name: "Quarry Data", value: 11 },
    ],
  },
  Grok: {
    visibility: 31,
    delta: 2,
    trend: [24, 25, 23, 26, 27, 26, 28, 27, 29, 28, 30, 31],
    rivals: [
      { name: "Lumen Metrics", value: 29 },
      { name: "Northwind Analytics", value: 22, you: true },
      { name: "BrightPath BI", value: 20 },
      { name: "Quarry Data", value: 14 },
    ],
  },
  ChatGPT: {
    visibility: 74,
    delta: 6,
    trend: [52, 55, 54, 58, 60, 59, 63, 65, 68, 70, 71, 74],
    rivals: [
      { name: "Northwind Analytics", value: 34, you: true },
      { name: "Lumen Metrics", value: 25 },
      { name: "BrightPath BI", value: 18 },
      { name: "Quarry Data", value: 13 },
    ],
  },
  Claude: {
    visibility: 52,
    delta: 4,
    trend: [40, 41, 43, 42, 44, 45, 47, 46, 48, 49, 51, 52],
    rivals: [
      { name: "Lumen Metrics", value: 28 },
      { name: "Northwind Analytics", value: 27, you: true },
      { name: "BrightPath BI", value: 21 },
      { name: "Quarry Data", value: 15 },
    ],
  },
  Gemini: {
    visibility: 58,
    delta: 3,
    trend: [47, 46, 48, 50, 49, 51, 52, 54, 53, 55, 57, 58],
    rivals: [
      { name: "Northwind Analytics", value: 30, you: true },
      { name: "Lumen Metrics", value: 27 },
      { name: "BrightPath BI", value: 20 },
      { name: "Quarry Data", value: 14 },
    ],
  },
};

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
