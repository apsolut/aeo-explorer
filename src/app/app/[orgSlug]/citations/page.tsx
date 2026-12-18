import Link from "next/link";
import { AnswerText } from "@/features/aeo/components/answer-text";
import { FormattedAnswer } from "@/features/aeo/components/formatted-answer";
import { stripMarkdownForPreview } from "@/features/aeo/lib/answer-markdown";
import { RangeTabs } from "@/features/aeo/components/dashboard/range-tabs";
import { FilterBar } from "@/features/aeo/components/reports/filter-bar";
import { brandVoiceCopy } from "@/features/aeo/lib/brand-voice";
import {
  type AnalyticsFilters,
  resolveDashboardRange,
  resolvePage,
} from "@/features/aeo/lib/constants";
import { contextSnippet, entityTermsOf } from "@/features/aeo/lib/mention-context";
import {
  getDashboardSnapshot,
  listAeoCompetitors,
  listCitations,
  type RecentCitation,
} from "@/features/aeo/queries";
import {
  type CitedSource,
  domainOf,
  getCitedSources,
  getVisibilityFacets,
} from "@/features/aeo/report-queries";
import { SourceList, SourcesEmpty } from "@/features/aeo/components/reports/source-list";
import { engineName } from "@/features/aeo/lib/engine-names";
import { workspaceCapabilities } from "@/features/aeo/lib/capabilities";
import { getAppContext } from "@/lib/tenancy";
import {
  EmptyState,
  ErrorBoundary,
  PageHeader,
  RelativeTime,
  SectionHeading,
  StatusBadge,
} from "@/shared/components";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";

const CITATIONS_LIMIT = 100;
const SNIPPET_PREVIEW_LENGTH = 160;

type CitationSearchParams = AnalyticsFilters & {
  domain?: string;
  q?: string;
};

function humanizeEntity(entityId: string): string {
  return entityId.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Citations — the evidence behind every number on Visibility.
 *
 * Accepts the same URL filters as the other reports, so "who mentioned Acme on
 * GPT-5.5 in the last 7 days" is one click from the brand table rather than a
 * dead-end list of the latest hundred rows.
 */
export default async function CitationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<CitationSearchParams>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const range = resolveDashboardRange(sp?.range);
  const ctx = await getAppContext(orgSlug);
  const base = `/app/${orgSlug}`;
  const self = `${base}/citations`;
  const page = resolvePage(sp?.page);
  const requestedDomain = sp?.domain?.trim() ?? "";
  const domain = requestedDomain ? domainOf(requestedDomain) : "";
  const activeDomain = domain || requestedDomain;
  const rawQuery = sp?.q?.trim() ?? "";
  const q = rawQuery.length >= 2 ? rawQuery : "";
  // Wording follows the workspace's brand voice — see lib/brand-voice.
  const voice = brandVoiceCopy(ctx.org.brandVoice);
  const { canRun } = workspaceCapabilities(ctx);

  const filters: AnalyticsFilters = {
    range: range.key,
    model: sp?.model,
    entity: sp?.entity,
    owned: sp?.owned,
    queryId: sp?.queryId,
  };

  const currentParams: CitationSearchParams = {
    ...filters,
    domain: activeDomain || undefined,
    q: q || undefined,
    page: page > 1 ? String(page) : undefined,
  };
  function citationHref(patch: Partial<CitationSearchParams> = {}): string {
    const next = { ...currentParams, ...patch };
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) {
      if (value != null && value !== "") params.set(key, value);
    }
    const query = params.toString();
    return query ? `${self}?${query}` : self;
  }

  const [citationsRaw, facets, comps, sources, snapshot] = await Promise.all([
    listCitations(ctx, CITATIONS_LIMIT, {
      model: filters.model,
      entityId: filters.entity,
      queryId: filters.queryId,
      owned: filters.owned,
      days: range.days,
      domain: requestedDomain,
      q,
      offset: (page - 1) * CITATIONS_LIMIT,
    }).catch(() => []),
    getVisibilityFacets(ctx),
    listAeoCompetitors(ctx).catch(() => []),
    getCitedSources(ctx, range.days).catch(() => [] as CitedSource[]),
    getDashboardSnapshot(ctx, range.days).catch(() => null),
  ]);
  // Tracked-brand terms: highlighting + mention-centred previews for every row,
  // including historic rows whose stored snippet is the whole answer.
  const entities = entityTermsOf(comps);

  const citations: RecentCitation[] = Array.isArray(citationsRaw) ? citationsRaw : [];
  const hasData = citations.length > 0;
  const hasFilters = Boolean(
    filters.model || filters.entity || filters.owned || filters.queryId || activeDomain || q,
  );

  const ownedCount = citations.filter((c) => c?.isOwned).length;
  const competitorCount = citations.length - ownedCount;
  const atCap = citations.length >= CITATIONS_LIMIT;
  const listTitle = `Quotes, page ${page}`;
  const searchHidden = [
    ["range", range.key],
    ["model", filters.model],
    ["entity", filters.entity],
    ["owned", filters.owned],
    ["queryId", filters.queryId],
    ["domain", activeDomain],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));

  return (
    <div className="flex w-full flex-col gap-8">
      <PageHeader
        title="Sources"
        description="The websites AI engines quote when they answer your buyers, and every quote that names a brand."
        actions={<RangeTabs basePath={self} current={range.key} filters={filters} />}
      />

      <ErrorBoundary>
        <section
          className="flex flex-col gap-3"
          aria-label="Websites the engines quote"
          data-testid="sources-domains"
        >
          <SectionHeading
            title="Websites the engines quote"
            description="Getting mentioned on these pages is the fastest way into AI answers."
          />
          {sources.length > 0 ? (
            <SourceList sources={sources} orgSlug={orgSlug} rangeKey={range.key} />
          ) : (
            <SourcesEmpty
              mentionCount={snapshot?.citations.total ?? citations.length}
              orgSlug={orgSlug}
              days={range.days}
              canRun={canRun}
            />
          )}
        </section>
      </ErrorBoundary>

      <SectionHeading
        className="-mb-2"
        title="Quotes that name a brand"
        description={
          hasData
            ? `${ownedCount} of these ${citations.length} quotes name you; ${competitorCount} name a competitor. Last ${range.days} days.`
            : "Sentences from AI answers that mention you or a competitor."
        }
      />

      <ErrorBoundary>
        <FilterBar
          basePath={self}
          filters={filters}
          facets={facets}
          voice={voice}
          show={["model", "entity", "owned"]}
        />
      </ErrorBoundary>

      <ErrorBoundary>
        <div className="flex flex-col gap-2">
          <form action={self} method="get" className="flex w-full max-w-xl gap-2">
            {searchHidden.map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search questions and quotes"
              aria-label="Search quotes"
              className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Button type="submit" size="sm" variant="outline">
              Search
            </Button>
          </form>
          {activeDomain || q ? (
            <div className="flex flex-wrap items-center gap-2" aria-label="Citation filters">
              {activeDomain ? (
                <Badge variant="secondary" className="gap-1 py-0.5 pl-2 pr-1">
                  <span className="max-w-64 break-words">source: {activeDomain}</span>
                  <Link
                    href={citationHref({ domain: undefined, page: undefined })}
                    aria-label={`Clear source filter ${activeDomain}`}
                    className="rounded-sm px-1 hover:bg-muted"
                  >
                    ×
                  </Link>
                </Badge>
              ) : null}
              {q ? (
                <Badge variant="secondary" className="gap-1 py-0.5 pl-2 pr-1">
                  <span className="max-w-64 break-words">search: {q}</span>
                  <Link
                    href={citationHref({ q: undefined, page: undefined })}
                    aria-label={`Clear search filter ${q}`}
                    className="rounded-sm px-1 hover:bg-muted"
                  >
                    ×
                  </Link>
                </Badge>
              ) : null}
            </div>
          ) : null}
        </div>
      </ErrorBoundary>

      <ErrorBoundary>
        <div className="rounded-[18px] border bg-card p-5 shadow-sm">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-sm font-medium">Page {page}</div>
            {canRun ? (
              <Link
                href={`${base}/monitor`}
                className="text-sm font-semibold text-primary hover:underline"
              >
                Run a check now
              </Link>
            ) : null}
          </div>

          {!hasData ? (
            <EmptyState
              title={hasFilters ? "No quotes match these filters" : "No quotes yet"}
              description={
                hasFilters
                  ? "Try a wider time range or clear a filter."
                  : canRun
                    ? "Run a check on your questions. Sentences that name you or a competitor will appear here."
                    : "Sentences that name you or a competitor will appear here once this workspace has run checks."
              }
              action={
                hasFilters ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href={`${self}?range=${range.key}`}>Clear filters</Link>
                  </Button>
                ) : canRun ? (
                  <Button asChild size="sm">
                    <Link href={`${base}/monitor`}>Go to questions</Link>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <ul className="divide-y text-sm" aria-label={listTitle}>
                {citations.map((c: RecentCitation) => {
                  const rawSnippet = (c.snippet || "").trim();
                  // Centre the preview on this row's brand, not on char 0 — a
                  // leading slice of a long answer usually doesn't contain the
                  // mention the row exists to evidence.
                  const rowEntities = entities.filter((e) => e.entityId === c.entityId);
                  const isTruncated = rawSnippet.length > SNIPPET_PREVIEW_LENGTH;
                  // The preview is an ellipsized fragment, not the verbatim
                  // record, so markdown emphasis markers are pure noise in it.
                  const previewSnippet = isTruncated
                    ? contextSnippet(rawSnippet, rowEntities, SNIPPET_PREVIEW_LENGTH / 2)
                    : rawSnippet;
                  const cleanPreview = stripMarkdownForPreview(previewSnippet);
                  const created =
                    c.createdAt instanceof Date
                      ? c.createdAt
                      : c.createdAt
                        ? new Date(c.createdAt)
                        : null;
                  const brand = c.label || humanizeEntity(c.entityId);
                  const sourceDomain = c.citationUrl ? domainOf(c.citationUrl) : "";
                  return (
                    <li key={c.id} className="py-2.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <StatusBadge status={c.isOwned ? "info" : "muted"}>
                          {c.isOwned ? "You" : "Competitor"}
                        </StatusBadge>
                        <Link
                          href={citationHref({ entity: c.entityId, page: undefined })}
                          className="font-medium hover:underline"
                        >
                          {brand}
                        </Link>
                        {c.model ? (
                          <Link
                            href={citationHref({ model: c.model, page: undefined })}
                            className="text-xs tabular-nums text-muted-foreground hover:underline"
                          >
                            {engineName(c.model)}
                          </Link>
                        ) : null}
                        {sourceDomain ? (
                          <a
                            href={c.citationUrl ?? "#"}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="text-xs text-primary hover:underline"
                          >
                            {sourceDomain} ↗
                          </a>
                        ) : null}
                        {created && (
                          <span className="text-xs tabular-nums text-muted-foreground/70">
                            <RelativeTime date={created} />
                          </span>
                        )}
                      </div>
                      {c.prompt ? (
                        <div className="mt-1 break-words text-xs text-muted-foreground">
                          Question: {c.prompt}
                        </div>
                      ) : null}
                      {isTruncated ? (
                        <details className="group mt-1">
                          {/* The toggle is amber on purpose: as plain primary
                              text it disappeared into the surrounding copy. */}
                          <summary className="cursor-pointer list-none rounded-sm leading-snug break-words text-foreground/90 hover:bg-muted/20 [&::-webkit-details-marker]:hidden">
                            <span className="group-open:hidden">
                              <AnswerText
                                text={cleanPreview}
                                entities={entities}
                                inline
                                className="leading-snug break-words text-foreground/90"
                              />{" "}
                              <span className="whitespace-nowrap text-xs font-semibold text-primary hover:underline">
                                Show more
                              </span>
                            </span>
                            <span className="hidden text-xs font-semibold text-primary hover:underline group-open:inline">
                              Show less
                            </span>
                          </summary>
                          {/* Expanded = the whole stored evidence; engines
                              answer in markdown, so render it as such instead
                              of leaving ** markers in the text. */}
                          <FormattedAnswer
                            text={rawSnippet}
                            entities={entities}
                            className="mt-1 text-sm text-foreground/90"
                          />
                        </details>
                      ) : (
                        <AnswerText
                          text={cleanPreview || "No snippet captured"}
                          entities={rawSnippet ? entities : []}
                          className="mt-1 leading-snug break-words text-foreground/90"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
              {atCap ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Showing {CITATIONS_LIMIT} matching quotes on this page.
                </p>
              ) : null}
            </>
          )}
          <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs">
            <span className="text-muted-foreground">Page {page}</span>
            <div className="flex gap-2">
              {page > 1 ? (
                <Button asChild size="sm" variant="outline">
                  <Link href={citationHref({ page: page === 2 ? undefined : String(page - 1) })}>
                    Previous
                  </Link>
                </Button>
              ) : null}
              {atCap ? (
                <Button asChild size="sm" variant="outline">
                  <Link href={citationHref({ page: String(page + 1) })}>Next</Link>
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </ErrorBoundary>
    </div>
  );
}
