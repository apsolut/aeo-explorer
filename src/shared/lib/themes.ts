/** Theme axis (design-system §4). Mode (light/dark) is the second axis via next-themes. */
export const THEMES = ["signal", "paper", "terminal"] as const;

export type ThemeName = (typeof THEMES)[number];

export const DEFAULT_THEME: ThemeName = "signal";

export const THEME_LABELS: Record<ThemeName, { name: string; hint: string }> = {
  signal: { name: "Growth", hint: "Friendly growth: coral and violet on cool white (default)" },
  paper: { name: "Paper", hint: "Warm editorial — terracotta on stone" },
  terminal: { name: "Terminal", hint: "Ops console — mint on near-black" },
};

export function isTheme(value: string | undefined | null): value is ThemeName {
  return (THEMES as readonly string[]).includes(value ?? "");
}

export const THEME_COOKIE = "theme";
