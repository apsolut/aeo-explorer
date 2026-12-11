import createMDX from "@next/mdx";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  pageExtensions: ["ts", "tsx", "md", "mdx"],
  typescript: {
    // Gate type safety exclusively via dedicated CI typecheck job (fast tsc --noEmit).
    // Ignore during `next build` to eliminate race between generated .next/types (cache-life.d.ts, routes.d.ts)
    // and Next's internal TS check phase ("Running TypeScript"). Also mitigates Windows/FS timing.
    // Ahrefs-grade: CI typecheck + lint + unit + e2e + build all must pass. Build focuses on bundle.
    ignoreBuildErrors: true,
  },
  // Next.js 16+ proxy (middleware) support via src/proxy.ts (session cookie gate + security headers on /app/*).
  // proxy.ts provides optimistic session sniff + CSP/HSTS/X-*/Referrer etc (vercel.json duplicates baseline).
  // Ahrefs-grade clean: removed legacy middleware.ts shim (was causing "both middleware and proxy detected").
  // Output tracing includes to prevent ENOENT nft.json / pages-manifest races in trace phase on Windows.
  // Broad src include reduces missing _not-found nft on clean builds. See build logs + CI hardening.
  // Build script (package.json) has multi-attempt + artifact-presence tolerance (BUILD_ID + manifests + static + server) for zero-fail on CI/Vercel/win races.
  // WINDOWS ONLY. This forces every route's trace to include the whole of src/,
  // which works around an nft/pages-manifest race seen on Windows dev builds.
  // On Linux (CI and Vercel) that race does not occur, and applying it there
  // inflates every serverless function with ~400 unrelated files — a fast route
  // to Vercel's 250 MB unzipped function limit. Scope it to the platform that
  // actually needs it.
  ...(process.platform === "win32"
    ? { outputFileTracingIncludes: { "/**/*": ["./src/proxy.ts", "./src/**/*"] } }
    : {}),
  // Externalize heavy AWS SDK (R2/S3) for stable bundling in prod builds (prevents chunk module not found during
  // prerender / api route tracing on Windows + pnpm + Next workers). Matches vercel + E2E prod.
  // /pricing was removed with the billing code; keep old links working.
  async redirects() {
    return [{ source: "/pricing", destination: "/managed", permanent: true }];
  },
  serverExternalPackages: ["@aws-sdk/client-s3", "@aws-sdk/s3-request-presigner"],
};

const withMDX = createMDX({});

export default withMDX(nextConfig);
