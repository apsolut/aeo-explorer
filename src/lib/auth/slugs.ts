/**
 * Slug helpers for organization creation (Phase 2).
 * Normalization mirrors the §3.4 policy: trim, collapse whitespace, lowercase, kebab.
 */
export function slugify(input: string): string {
  const base = input
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replaceAll(/[̀-ͯ]/g, "") // strip diacritics
    .replaceAll(/[^a-z0-9\s-]/g, "")
    .replaceAll(/[\s_]+/g, "-")
    .replaceAll(/-+/g, "-")
    .replaceAll(/^-|-$/g, "");
  return base || "workspace";
}

/**
 * Returns the first candidate not rejected by `isTaken`: base, base-2, base-3, ...
 * Falls back to a random suffix after `maxAttempts` to stay bounded.
 */
export async function uniqueSlug(
  name: string,
  isTaken: (candidate: string) => Promise<boolean>,
  maxAttempts = 25,
): Promise<string> {
  const base = slugify(name);
  if (!(await isTaken(base))) return base;
  for (let n = 2; n <= maxAttempts; n++) {
    const candidate = `${base}-${n}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  return `${base}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Personal workspace display name: "Ada's workspace" from "Ada Lovelace". */
export function personalOrgName(userName: string | null | undefined): string {
  const first = userName?.trim().split(/\s+/)[0];
  return first ? `${first}'s workspace` : "My workspace";
}
