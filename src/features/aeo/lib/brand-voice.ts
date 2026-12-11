import type { BrandVoice } from "@/lib/db/schema";

/**
 * How a workspace refers to the brand it tracks.
 *
 * Two genuinely different relationships share this product: a company tracking
 * itself, and an agency or analyst tracking a client's brand. "You" is wrong
 * for the second and "Main brand" is cold for the first, so the workspace picks.
 *
 * Why a closed set rather than a free-text label: the phrase lands in several
 * grammatical slots that do NOT take the same words — a badge ("You"), an
 * inline fragment ("17% you"), a filter option ("Yours only"), a column header
 * ("Your mentions"). One string cannot fill all four without reading wrong
 * somewhere, so each voice carries its own wording for every slot.
 *
 * Pure and client-safe: no db, no server-only imports.
 */

export interface BrandVoiceCopy {
  /** Short chip next to the brand in tables and lists. */
  badge: string;
  /** Sentence fragment: `17% ${inline}`. Lowercase. */
  inline: string;
  /** Filter option and active-chip text. */
  filterOption: string;
  /** Column header over the tracked brand's mention count. */
  columnHeader: string;
  /** Label for the setting itself, shown in workspace settings. */
  settingLabel: string;
  /** One line explaining when to pick this. */
  settingHint: string;
}

const COPY: Record<BrandVoice, BrandVoiceCopy> = {
  main: {
    badge: "Main",
    inline: "main brand",
    filterOption: "Main brand only",
    columnHeader: "Main brand",
    settingLabel: "Main brand",
    settingHint:
      "Neutral. Right when you track a brand you don't own — an agency, analyst or demo workspace.",
  },
  you: {
    badge: "You",
    inline: "you",
    filterOption: "Yours only",
    columnHeader: "Your mentions",
    settingLabel: "You",
    settingHint: "Personal. Right when the workspace belongs to the brand being tracked.",
  },
  ours: {
    badge: "Ours",
    inline: "our brand",
    filterOption: "Our brand only",
    columnHeader: "Our mentions",
    settingLabel: "Our brand",
    settingHint: "Team voice. Same as “You”, phrased for a shared company workspace.",
  },
};

/** Copy for a workspace's voice; falls back to the neutral wording. */
export function brandVoiceCopy(voice: BrandVoice | null | undefined): BrandVoiceCopy {
  return COPY[(voice ?? "main") as BrandVoice] ?? COPY.main;
}
