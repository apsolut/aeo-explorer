/**
 * Design-boundary gate (design-system §9.2) — run with `bun run check:boundaries`.
 *
 * Checks:
 *  (a) raw palette classes (bg-zinc-500, text-blue-600, …) in src/features/**
 *      and src/shared/components/** — semantic tokens only;
 *  (b) arbitrary `shadow-[…]` values in the same scope — depth is a theme
 *      primitive, components consume shadow-xs..lg;
 *  (c) `recharts` imports anywhere in src/ outside src/shared/components/charts/
 *      — features chart only through the §5 kit.
 *  (d) cross-feature imports inside features/ (Annex B hygiene).
 *  (e) buyer product names (brand-intel, analyst, tracking, ...) in
 *      lib/ or shared/ (C§4.3 import-graph hygiene; regex as lightweight
 *      proxy until a full import-graph AST guard). The kit intentionally
 *      ships the deletable "example-notes" demo (features/ + schema
 *      registration) and uses voice-notes as a generic feature-key example
 *      in storage tests. These do not violate the rule.
 *
 * src/shared/components/charts/** is exempt from (a)/(b) (the kit may speak
 * raw color when vendoring), *.css files are never scanned (theme CSS defines
 * the raw values), and any line containing `// theme-exempt: <reason>` is
 * skipped. Exit 1 with file:line per violation.
 */

import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");

const SCAN_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mdx"]);
const EXEMPT_MARKER = "// theme-exempt:";

const RAW_PALETTE =
  /\b(?:bg|text|border|ring|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+\b/;
const ARBITRARY_SHADOW = /shadow-\[/;
const RECHARTS_IMPORT = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']recharts(?:["']|\/)/;
const CROSS_FEATURE_IMPORT =
  /from\s+['"](?:\.\.\/|features\/)[^'"]*features\/(?!example-notes|chat|settings|notifications|onboarding)[^'"]*['"]/;
const PRODUCT_IN_KIT = /\b(brand-intel|analyst)\b/i;

interface Violation {
  file: string;
  line: number;
  rule: string;
  text: string;
}

/** Posix-style path relative to the repo root, for matching and printing. */
function rel(file: string): string {
  return relative(ROOT, file).replaceAll("\\", "/");
}

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules") continue;
      yield* walk(full);
    } else if (entry.isFile() && SCAN_EXTENSIONS.has(extname(entry.name))) {
      yield full;
    }
  }
}

function inTokenScope(path: string): boolean {
  // (a)/(b) scope: features + shared components, minus the chart kit.
  if (path.startsWith("src/shared/components/charts/")) return false;
  return path.startsWith("src/features/") || path.startsWith("src/shared/components/");
}

function chartsKitFile(path: string): boolean {
  return path.startsWith("src/shared/components/charts/");
}

const violations: Violation[] = [];
let scanned = 0;

for (const file of walk(SRC)) {
  const path = rel(file);
  const checkTokens = inTokenScope(path);
  const checkRecharts = !chartsKitFile(path); // (c) scans ALL of src/
  if (!checkTokens && !checkRecharts) continue;

  scanned += 1;
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((text, index) => {
    if (text.includes(EXEMPT_MARKER) || text.includes("// boundary-exempt:")) return;
    const line = index + 1;
    if (checkTokens && RAW_PALETTE.test(text)) {
      violations.push({ file: path, line, rule: "raw-palette", text });
    }
    if (checkTokens && ARBITRARY_SHADOW.test(text)) {
      violations.push({ file: path, line, rule: "arbitrary-shadow", text });
    }
    if (checkRecharts && RECHARTS_IMPORT.test(text)) {
      violations.push({ file: path, line, rule: "recharts-outside-kit", text });
    }
    if (path.startsWith("src/features/") && CROSS_FEATURE_IMPORT.test(text)) {
      violations.push({ file: path, line, rule: "cross-feature-import", text });
    }
    if (
      (path.startsWith("src/lib/") || path.startsWith("src/shared/")) &&
      !chartsKitFile(path) &&
      PRODUCT_IN_KIT.test(text)
    ) {
      // Skip tests (they legitimately use example product names as test data)
      // and comment lines. "example-notes" + generic voice-notes are allowed
      // as the kit's built-in deletable demo (see Annex B / product-spec-template).
      if (path.includes(".test.") || text.trim().startsWith("//") || text.includes("/*")) {
        return;
      }
      violations.push({ file: path, line, rule: "product-name-in-kit", text });
    }
  });
}

if (violations.length > 0) {
  console.error(`Design-boundary violations (${violations.length}) — design-system §9.2:\n`);
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} [${v.rule}] ${v.text.trim()}`);
  }
  console.error(
    "\nFix: use semantic token utilities (bg-background, text-muted-foreground, shadow-sm, …)," +
      "\nchart through @/shared/components/charts, or append `// theme-exempt: <reason>` / `// boundary-exempt: <reason>` if truly exempt.",
  );
  process.exit(1);
}

console.info(`OK: design boundaries clean (${scanned} files scanned).`);
