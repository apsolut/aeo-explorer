/**
 * Pure mention detection and scoring.
 *
 * Extracted from monitor-core so the run writer can use it without a circular
 * import. No db, no env, no provider SDKs — which also makes it directly
 * unit-testable, and this is the code the whole product's accuracy rests on:
 * a false positive inflates a rival's share of voice, a miss understates yours.
 */

/**
 * Does `term` appear in `text` as a standalone token?
 *
 * The boundary rule is "not alphanumeric on either side", which keeps "Air" out
 * of "Airbnb". When `caseSensitive`, the comparison runs against the ORIGINAL
 * text: capitalisation is the only signal separating a brand from the common
 * word it borrows, and lowercasing both sides discards it. Measured over a
 * corpus of coding prose, exact case removed the false positives on Bolt,
 * Lovable, Emergent, Codex and Windsurf without missing a real mention.
 */
export function termAppearsIn(term: string, text: string, caseSensitive = false): boolean {
  const t = String(term).trim();
  if (t.length < 2) return false; // avoid trivial matches
  const escaped = (caseSensitive ? t : t.toLowerCase()).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const boundary = caseSensitive ? "[^A-Za-z0-9]" : "[^a-z0-9]";
  const re = new RegExp(`(?:^|${boundary})${escaped}(?:$|${boundary})`, caseSensitive ? "" : "i");
  return re.test(caseSensitive ? String(text) : String(text).toLowerCase());
}

/**
 * Detect entity mentions (main brand or competitors) in an LLM answer, from
 * each entity's name + aliases.
 *
 * Entities flagged matchCaseSensitive require exact case, which is what lets a
 * bare brand name like "Bolt" or "Lovable" be tracked at all; without it they
 * have to be qualified ("Bolt.new", "Lovable.dev") and then undercount every
 * answer that uses the short form.
 */
export async function detectMentionedEntities(
  text: string,
  comps: Array<{
    entityId: string;
    name: string;
    aliases?: string[];
    matchCaseSensitive?: boolean;
  }>,
): Promise<string[]> {
  if (!text || !comps.length) return [];
  const out = new Set<string>();
  for (const c of comps) {
    for (const cand of [c.name, ...(c.aliases || [])].filter(Boolean)) {
      if (termAppearsIn(String(cand), text, !!c.matchCaseSensitive)) {
        out.add(c.entityId);
        break;
      }
    }
  }
  return Array.from(out);
}

/** Share of this run's model answers that mentioned the main brand, as a %. */
export function computeVisibility(results: { mention: boolean }[]): number {
  if (!results.length) return 0;
  const mentions = results.filter((r) => r.mention).length;
  return Math.round((mentions / results.length) * 100);
}
