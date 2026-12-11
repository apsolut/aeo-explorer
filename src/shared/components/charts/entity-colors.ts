import type { CSSProperties } from "react";

/**
 * Entity identity colors (design-system §5, the SEMrush layer).
 *
 * Entities (brands, competitors, providers) carry STABLE identity colors
 * across ALL surfaces: chart series, legends, table dots, entity chips.
 * Resolution: explicit stored color if the entity defines one, else a
 * deterministic hash of the entity id into the theme-scoped categorical ramp
 * `--cat-1..12` (each theme x mode defines the 12 steps; consumers never see
 * raw color values).
 *
 * Positional `--chart-1..5` remains for non-entity series (metrics over time,
 * period comparisons); entity series ALWAYS use this resolver.
 */

/**
 * Size of the categorical ramp (design-system §2). 8 validated slots — the ramp was
 * CVD-validated as a set of 8 (see globals.css); `--cat-9..12` remain as aliases of
 * slots 1–4 for backward compatibility but the resolver only assigns 1–8.
 */
export const CAT_COUNT = 8;

/** 32-bit FNV-1a — deterministic, dependency-free, well dispersed for short ids. */
export function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Deterministic categorical slot (1-based) for an entity id. */
export function catIndex(entityId: string): number {
  return (fnv1a(entityId) % CAT_COUNT) + 1;
}

/**
 * Resolve an entity's identity color: an explicit stored color wins, otherwise
 * the deterministic `var(--cat-n)` slot. Theme and mode resolve the actual
 * value at paint time, so the same call works in all 6 combos.
 */
export function entityColor(entityId: string, explicit?: string | null): string {
  return explicit ?? `var(--cat-${catIndex(entityId)})`;
}

/** Record-tag chip look for an arbitrary identity color: ~12% wash + full-strength text. */
export function chipStyleForColor(color: string): CSSProperties {
  return {
    backgroundColor: `color-mix(in oklch, ${color} 12%, transparent)`,
    color,
  };
}

/**
 * Record-tag chip style for an entity: `bg = cat-n at ~12% alpha, text = cat-n`
 * (§5), so chip and chart color always agree without a second token set.
 */
export function chipStyle(entityId: string, explicit?: string | null): CSSProperties {
  return chipStyleForColor(entityColor(entityId, explicit));
}

/**
 * AEO mention/visibility color (§5 + AEO use cases, PLAN §13): success green when the brand
 * / entity is *mentioned* (owned visibility in the LLM answer) vs muted-foreground when
 * missing. Use with RankedBars (via `mentioned?: boolean` on datum — fully supported for
 * true=green owned, false=muted missing), or any chart fill / custom.
 *
 * Real visibility run data: `aeoLlmResponses.mention` (boolean per model) or aeoCitations.isOwned.
 * Primary AEO viz: model visibility (owned vs missing per LLM in latest swarm run).
 * See: RankedBars (AEO sort + tooltip), ModelVisibilityChart, runsToRankedModelData adapter,
 * visibility page, dashboard mentions.
 * Example: map run models → { id: model, label: model, value: 100, mentioned: mention }
 */
export function mentionColor(mentioned: boolean): string {
  return mentioned ? "var(--success)" : "var(--muted-foreground)";
}
