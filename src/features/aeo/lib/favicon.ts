/**
 * Favicon helper util for AEO competitors (and shared use).
 * Resolves a public favicon URL from a website string without external deps.
 * Uses Google s2 favicons service (widely available, no key, real data).
 * Returns undefined on invalid input (never throws, safe for storage).
 */
export function resolveFavicon(website: string | null | undefined, size = 64): string | undefined {
  if (!website || typeof website !== "string") return undefined;
  let host: string;
  try {
    // Accept bare domains or full urls; force https for parsing.
    const candidate = website.trim();
    const url = candidate.includes("://") ? new URL(candidate) : new URL(`https://${candidate}`);
    host = url.hostname.toLowerCase();
    if (!host || host.includes(" ") || host.length < 3) return undefined;
  } catch {
    return undefined;
  }
  // Real, cacheable public endpoint. sz param for quality.
  // Used for auto on competitor add/update + live preview + list rendering (raw img with onError fallback to initial).
  // Production: no server fetch of bytes (url is resolved on render), works for bare domains + full urls.
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=${size}`;
}

/** Convenience: returns the favicon or a safe data-less fallback string for UI (optional). */
export function resolveFaviconOrDefault(website: string | null | undefined, size = 64): string {
  return resolveFavicon(website, size) ?? "";
}

/**
 * AUTO FAVICON AGENT (server-only).
 * On competitor add/update: resolve remote (google s2), then attempt to download + persist
 * a local copy under public/favicons/ using a stable slug (based on entity or host).
 * Returns local /favicons/... path if write succeeds (static served), else falls back to remote URL.
 * This fulfills "public/favicon or remote" + auto on add.
 * Safe: never throws; uses dynamic imports so client-side imports of this module stay clean.
 * Creates dir on first use. Favicons are real fetched bytes (png).
 */
export async function persistFavicon(
  website: string | null | undefined,
  preferredSlug?: string,
  size = 64,
): Promise<string | undefined> {
  const remote = resolveFavicon(website, size);
  if (!remote) return undefined;

  // STRICT server-only (Competitors 06): persistFavicon + fs write NEVER on client.
  // All calls are dynamic import() from server actions (add/update). resolve* are the only client-safe.
  if (typeof window !== "undefined") {
    // Defensive: never attempt fs in browser; callers in prod never hit.
    return remote;
  }

  try {
    // Dynamic + webpackIgnore to avoid client bundle analysis of node: scheme (fixes UnhandledSchemeError in prod build when client imports resolve*).
    // persistFavicon never runs on client (guarded), but the source is statically reachable via competitors-manager import of resolve helper.
    const [{ writeFile, mkdir }, pathMod] = await Promise.all([
      import(/* webpackIgnore: true */ "node:fs/promises" as any),
      import(/* webpackIgnore: true */ "node:path" as any),
    ]);

    // Parse host for fallback slug
    let host = "favicon";
    try {
      const candidate = (website || "").trim();
      const u = candidate.includes("://") ? new URL(candidate) : new URL(`https://${candidate}`);
      host = u.hostname.toLowerCase().replace(/^www\./, "");
    } catch {} // SEC-30: best-effort URL parse for host slug; non fatal, favicon optional.

    const base =
      (preferredSlug || host || "comp")
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || "comp";

    const fileName = `${base}.png`;
    const dir = pathMod.join(process.cwd(), "public", "favicons");
    await mkdir(dir, { recursive: true });

    const imgRes = await fetch(remote, { signal: AbortSignal.timeout(8000) });
    if (!imgRes.ok) throw new Error(`fetch ${imgRes.status}`);

    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length < 50) throw new Error("tiny image");

    const outPath = pathMod.join(dir, fileName);
    await writeFile(outPath, buf);

    // Return static path served from public/
    return `/favicons/${fileName}`;
  } catch {
    // Fallback to remote (public s2 works everywhere, no write needed)
    return remote;
  }
}
