/**
 * Pure stacking logic for StackedSeries (design-system §6.7), kept free of
 * React and recharts so it unit-tests in a plain node environment.
 *
 * AEO: used when preparing share-of-voice time series from aggregated visibility runs
 * (one row per date bucket, keys = tracked entity/brand ids).
 */

/** One bucket: the x value (e.g. `date`) plus a number per entity id. */
export type StackedDatum = Record<string, string | number | null | undefined>;

export type StackEntity = {
  id: string;
  label: string;
  /** Explicit stored identity color; falls back to the deterministic resolver. */
  color?: string;
};

/** Max entity bands before the rest aggregate into a muted "Other" (§6.7). */
export const MAX_VISIBLE_ENTITIES = 8;

/** Reserved data key for the aggregated "Other" band. */
export const OTHER_KEY = "__other";

function numberAt(row: StackedDatum, key: string): number {
  const value = row[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Average value per entity over the selected range (missing buckets count as 0). */
export function averageByEntity(
  data: readonly StackedDatum[] | null | undefined,
  entities: readonly StackEntity[] | null | undefined,
): Map<string, number> {
  const safeData: readonly StackedDatum[] = Array.isArray(data) ? data : [];
  const safeEntities: readonly StackEntity[] = Array.isArray(entities) ? entities : [];
  const averages = new Map<string, number>();
  for (const entity of safeEntities) {
    let sum = 0;
    for (const row of safeData) {
      sum += numberAt(row, entity.id);
    }
    averages.set(entity.id, safeData.length === 0 ? 0 : sum / safeData.length);
  }
  return averages;
}

/**
 * Stacking order, computed ONCE per view (§6.7): sort by average value over
 * the selected range, descending, so the largest band sits at the bottom of
 * the stack. Ties keep the caller's order. Never reshuffled per bucket.
 */
export function computeStackOrder(
  data: readonly StackedDatum[] | null | undefined,
  entities: readonly StackEntity[] | null | undefined,
): StackEntity[] {
  const safeData: readonly StackedDatum[] = Array.isArray(data) ? data : [];
  const safeEntities: readonly StackEntity[] = Array.isArray(entities) ? entities : [];
  const averages = averageByEntity(safeData, safeEntities);
  return safeEntities
    .map((entity, index) => ({ entity, index }))
    .sort((a, b) => {
      const diff = (averages.get(b.entity.id) ?? 0) - (averages.get(a.entity.id) ?? 0);
      return diff !== 0 ? diff : a.index - b.index;
    })
    .map(({ entity }) => entity);
}

export type PreparedStack = {
  /** Rows, with the aggregated OTHER_KEY column added when entities overflow. */
  data: StackedDatum[];
  /** Visible entities in stack order (bottom of the stack first). */
  series: StackEntity[];
  /** True when overflow entities were aggregated into the "Other" band. */
  hasOther: boolean;
};

/**
 * Orders the stack and aggregates overflow (§6.7): with more than `max`
 * entities, the smallest-by-average aggregate into one muted "Other" band,
 * stacked last (on top).
 */
export function prepareStack(
  data: readonly StackedDatum[] | null | undefined,
  entities: readonly StackEntity[] | null | undefined,
  max: number = MAX_VISIBLE_ENTITIES,
): PreparedStack {
  const safeData: readonly StackedDatum[] = Array.isArray(data) ? data : [];
  const safeEntities: readonly StackEntity[] = Array.isArray(entities) ? entities : [];
  const ordered = computeStackOrder(safeData, safeEntities);
  if (ordered.length <= max) {
    return { data: [...safeData], series: ordered, hasOther: false };
  }
  const visible = ordered.slice(0, max);
  const overflow = ordered.slice(max);
  const rows = safeData.map((row) => {
    let sum = 0;
    for (const entity of overflow) {
      sum += numberAt(row, entity.id);
    }
    return { ...row, [OTHER_KEY]: sum };
  });
  return { data: rows, series: visible, hasOther: true };
}
