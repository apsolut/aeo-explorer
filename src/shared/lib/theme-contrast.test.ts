// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { THEMES } from "./themes";

/**
 * Design-system guardrail §9.1: per theme × mode, WCAG contrast holds.
 * Self-contained oklch → linear-sRGB → relative-luminance (Ottosson matrices),
 * no color dependency. A failing pair names the exact token to fix.
 */

type Rgb = { r: number; g: number; b: number };

function oklchToLinearSrgb(L: number, C: number, hDeg: number): Rgb {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  return {
    r: clamp(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
    g: clamp(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
    b: clamp(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
  };
}

function luminance(c: Rgb): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

type TokenMap = Record<string, Rgb>;

/** Parse `--token: oklch(L C H);` declarations from a CSS block body. */
function parseTokens(block: string): TokenMap {
  const map: TokenMap = {};
  const re = /--([\w-]+):\s*oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)/g;
  for (const match of block.matchAll(re)) {
    const [, name, l, c, h] = match;
    if (name && l && c && h) {
      map[name] = oklchToLinearSrgb(Number(l), Number(c), Number(h));
    }
  }
  return map;
}

const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8").replaceAll(
  /\/\*[\s\S]*?\*\//g,
  "",
);

/** Extract the body of the rule whose selector list contains `needle`. */
function blockFor(needle: string): string {
  const blocks = css.matchAll(/([^{}]+)\{([^{}]*)\}/g);
  for (const [, selector, body] of blocks) {
    if (selector?.split(",").some((s) => s.trim() === needle)) return body ?? "";
  }
  throw new Error(`No CSS block for selector: ${needle}`);
}

function tokensFor(theme: string, mode: "light" | "dark"): TokenMap {
  const light = parseTokens(blockFor(`[data-theme="${theme}"]`));
  if (mode === "light") return light;
  return { ...light, ...parseTokens(blockFor(`[data-theme="${theme}"].dark`)) };
}

const REQUIRED_PAIRS: Array<{ fg: string; bg: string; min: number }> = [
  { fg: "foreground", bg: "background", min: 4.5 },
  { fg: "muted-foreground", bg: "background", min: 4.5 },
  { fg: "primary-foreground", bg: "primary", min: 4.5 },
  { fg: "card-foreground", bg: "card", min: 4.5 },
  { fg: "destructive-foreground", bg: "destructive", min: 4.5 },
  { fg: "sidebar-foreground", bg: "sidebar", min: 4.5 },
  { fg: "chart-1", bg: "background", min: 3.0 },
  { fg: "chart-2", bg: "background", min: 3.0 },
  { fg: "chart-3", bg: "background", min: 3.0 },
  { fg: "chart-4", bg: "background", min: 3.0 },
  { fg: "chart-5", bg: "background", min: 3.0 },
  // Entity identity ramp (§5): every categorical step readable on background.
  ...Array.from({ length: 12 }, (_, i) => ({ fg: `cat-${i + 1}`, bg: "background", min: 3.0 })),
  { fg: "border", bg: "background", min: 1.3 },
];

describe.each(THEMES)("theme %s", (theme) => {
  describe.each(["light", "dark"] as const)("%s mode", (mode) => {
    const tokens = tokensFor(theme, mode);

    it("defines the full color contract", () => {
      for (const required of [
        "background",
        "foreground",
        "primary",
        "primary-foreground",
        "muted",
        "muted-foreground",
        "border",
        "ring",
        "success",
        "warning",
        "sidebar",
        "sidebar-foreground",
      ]) {
        expect(tokens[required], `missing --${required}`).toBeDefined();
      }
    });

    it.each(REQUIRED_PAIRS)("$fg on $bg ≥ $min:1", ({ fg, bg, min }) => {
      const fgColor = tokens[fg];
      const bgColor = tokens[bg];
      expect(fgColor, `missing --${fg}`).toBeDefined();
      expect(bgColor, `missing --${bg}`).toBeDefined();
      if (!fgColor || !bgColor) return;
      const ratio = contrast(fgColor, bgColor);
      expect(
        ratio,
        `${theme}/${mode}: --${fg} on --${bg} = ${ratio.toFixed(2)}`,
      ).toBeGreaterThanOrEqual(min);
    });
  });
});
