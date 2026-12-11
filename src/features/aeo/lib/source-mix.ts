import {
  CHANNEL_LABELS,
  classifySourceHost,
  isProviderRedirect,
  type SourceChannel,
} from "./source-channels";

export type ChannelSlice = {
  channel: SourceChannel;
  label: string;
  citations: number;
  domains: number;
  percent: number;
  topDomain: string | null;
};

type SourceMixInput = {
  domain: string;
  citations: number;
  sampleUrl?: string | null;
};

type ChannelAccumulator = {
  citations: number;
  domainTotals: Map<string, number>;
};

/**
 * Assign whole percentages without losing or inventing points to rounding.
 * Equal remainders retain the report's citation/label order, making the result
 * deterministic as well as guaranteed to total 100.
 */
function largestRemainderPercentages(citations: number[], total: number): number[] {
  if (total <= 0 || citations.length === 0) return citations.map(() => 0);

  const exact = citations.map((value) => (value / total) * 100);
  const rounded = exact.map(Math.floor);
  let remaining = 100 - rounded.reduce((sum, value) => sum + value, 0);
  const remainderOrder = exact
    .map((value, index) => ({ index, remainder: value - (rounded[index] ?? 0) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

  for (const { index } of remainderOrder) {
    if (remaining <= 0) break;
    rounded[index] = (rounded[index] ?? 0) + 1;
    remaining -= 1;
  }

  return rounded;
}

export function buildSourceMix(sources: SourceMixInput[]): {
  slices: ChannelSlice[];
  totalCitations: number;
  redirectDomains: number;
} {
  if (sources.length === 0) {
    return { slices: [], totalCitations: 0, redirectDomains: 0 };
  }

  const channels = new Map<SourceChannel, ChannelAccumulator>();
  const redirects = new Set<string>();

  for (const source of sources) {
    if (source.sampleUrl && isProviderRedirect(source.sampleUrl)) {
      redirects.add(source.domain);
      continue;
    }

    const channel = classifySourceHost(source.domain);
    const accumulator = channels.get(channel) ?? {
      citations: 0,
      domainTotals: new Map<string, number>(),
    };
    accumulator.citations += source.citations;
    accumulator.domainTotals.set(
      source.domain,
      (accumulator.domainTotals.get(source.domain) ?? 0) + source.citations,
    );
    channels.set(channel, accumulator);
  }

  const slices = [...channels.entries()]
    .map(([channel, accumulator]) => {
      const topDomain = [...accumulator.domainTotals.entries()].sort(
        ([domainA, citationsA], [domainB, citationsB]) =>
          citationsB - citationsA || domainA.localeCompare(domainB),
      )[0]?.[0];

      return {
        channel,
        label: CHANNEL_LABELS[channel],
        citations: accumulator.citations,
        domains: accumulator.domainTotals.size,
        percent: 0,
        topDomain: topDomain ?? null,
      } satisfies ChannelSlice;
    })
    .sort((a, b) => b.citations - a.citations || a.label.localeCompare(b.label));

  const totalCitations = slices.reduce((sum, slice) => sum + slice.citations, 0);
  const percentages = largestRemainderPercentages(
    slices.map((slice) => slice.citations),
    totalCitations,
  );

  return {
    slices: slices.map((slice, index) => ({ ...slice, percent: percentages[index] ?? 0 })),
    totalCitations,
    redirectDomains: redirects.size,
  };
}
