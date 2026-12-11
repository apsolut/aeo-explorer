#!/usr/bin/env node
// Friendly growth visual check (docs/design/DESIGN-SYSTEM.md §11).
// Usage: node scripts/visual-check.mjs <baseUrl> <route> [route...]
//   env WIDTHS=1440,1024,768,390  SHOTS=dir (optional, saves full-page PNGs)
//   env CHROMIUM_PATH=/path/to/chrome when the Playwright browser is not installed
//   env CHECK_EMAIL / CHECK_PASSWORD to sign in first (for /app routes). Use a local test account only.
// Exits 1 when any page has horizontal overflow, ellipsis/line-clamp, clipped text, text under 13px,
// or a "#" link in the header nav.
import fs from "node:fs";
import { chromium } from "@playwright/test";

const [base, ...routes] = process.argv.slice(2);
if (!base || routes.length === 0) {
  console.error("usage: node scripts/visual-check.mjs <baseUrl> <route> [route...]");
  process.exit(2);
}
const widths = (process.env.WIDTHS || "1440,1024,768,390").split(",").map(Number);
const shots = process.env.SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const ctx = await browser.newContext({ reducedMotion: "reduce" });
if (process.env.CHECK_EMAIL && process.env.CHECK_PASSWORD) {
  const r = await ctx.request.post(`${base}/api/auth/sign-in/email`, {
    data: { email: process.env.CHECK_EMAIL, password: process.env.CHECK_PASSWORD },
    headers: { origin: base },
  });
  console.log(`sign-in: HTTP ${r.status()}`);
}

let failures = 0;
for (const route of routes) {
  for (const w of widths) {
    const page = await ctx.newPage();
    await page.setViewportSize({ width: w, height: w < 500 ? 844 : 900 });
    await page.goto(base + route, { waitUntil: "load" });
    await page.waitForTimeout(1000);
    const m = await page.evaluate(() => {
      const de = document.documentElement;
      const visible = [...document.querySelectorAll("body *")].filter(
        (e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden",
      );
      const hasText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const label = (e) => (e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
      const ellipsis = visible.filter((e) => {
        const cs = getComputedStyle(e);
        return cs.textOverflow === "ellipsis" || (cs.webkitLineClamp && cs.webkitLineClamp !== "none");
      });
      const clipped = visible.filter((e) => {
        const cs = getComputedStyle(e);
        if (e.clientWidth <= 2 || e.closest(".sr-only")) return false;
        return ["hidden", "clip"].includes(cs.overflowX) && e.scrollWidth > e.clientWidth + 2 && hasText(e);
      });
      const small = visible.filter(
        (e) => hasText(e) && parseFloat(getComputedStyle(e).fontSize) < 13 && !e.closest("svg,[aria-hidden=true],.sr-only"),
      );
      const anchors = document.querySelectorAll("header nav a[href^='#'], header > a[href^='#']").length;
      return {
        overflowPx: de.scrollWidth - de.clientWidth,
        ellipsis: ellipsis.map(label).slice(0, 5),
        clipped: clipped.map(label).slice(0, 5),
        under13px: small.map((e) => `${getComputedStyle(e).fontSize} ${label(e)}`).slice(0, 5),
        headerAnchors: anchors,
      };
    });
    const bad = m.overflowPx > 0 || m.ellipsis.length || m.clipped.length || m.under13px.length || m.headerAnchors;
    if (bad) failures++;
    console.log(`${bad ? "FAIL" : "ok  "} ${route} @${w}`, bad ? JSON.stringify(m) : "");
    if (shots) {
      const name = `${route.replace(/^\//, "").replace(/[/?=&]+/g, "_") || "home"}-${w}.png`;
      await page.screenshot({ path: `${shots}/${name}`, fullPage: true });
    }
    await page.close();
  }
}
await browser.close();
process.exit(failures ? 1 : 0);
