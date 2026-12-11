"use client";

/**
 * One demo per master-barrel export (design-system §9.3/§9.4), keyed by
 * RegistryName so the typechecker enforces completeness in both directions:
 * a registry name without a demo or a demo without a registry name fails
 * `bun run typecheck`. All fixtures come from shared/lib/demo-data (DEMO_*,
 * deterministic) and everything renders from semantic tokens only, so each
 * entry must look right in all 6 theme x mode combos.
 */

import type { ColumnDef } from "@tanstack/react-table";
import { GaugeIcon, InboxIcon, MoreHorizontalIcon, ShieldCheckIcon, ZapIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  ActionForm,
  ActionFormRootError,
  ActivityFeed,
  AttentionList,
  averageByEntity,
  BentoCard,
  BentoGrid,
  BrowserFrame,
  CAT_COUNT,
  CardGridSkeleton,
  ChartFrame,
  ComparisonBars,
  type ComparisonDatum,
  ConfirmDialog,
  CopyButton,
  CTASection,
  catIndex,
  chipStyle,
  chipStyleForColor,
  computeStackOrder,
  DataTable,
  DefaultErrorFallback,
  DeltaBadge,
  DetailMetaItem,
  DetailShell,
  DetailSkeleton,
  EmptyState,
  ErrorBoundary,
  Eyebrow,
  entityColor,
  fnv1a,
  formatCompact,
  formatDateShort,
  formatDateTick,
  formatDelta,
  formatPercent,
  HeaderAuthButton,
  Hero,
  KpiCard,
  LogoRow,
  MAX_VISIBLE_ENTITIES,
  ModeToggle,
  OrgSwitcher,
  OTHER_KEY,
  PageHeader,
  PullQuote,
  prepareStack,
  RankedBars,
  RelativeTime,
  SectionHeading,
  SelectField,
  SettingsRow,
  SettingsSection,
  SidebarNav,
  SlugInput,
  Sparkline,
  Spinner,
  type StackedDatum,
  StackedSeries,
  StatBlock,
  StatusBadge,
  type StatusBadgeStatus,
  SubmitButton,
  SwitchField,
  TableSkeleton,
  TextareaField,
  TextField,
  ThemeSwitcher,
  TrendLine,
  type TrendSeries,
  TypeToConfirmDialog,
  toastResult,
  UserMenu,
  useActionFieldErrors,
  VersionAnnotation,
  WeeklyActionPlanPreview,
} from "@/shared/components";
import { useNonce } from "@/shared/components/theme/theme-provider";
import { Button } from "@/shared/components/ui/button";
import { Switch } from "@/shared/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import type { ActionResult } from "@/shared/lib/action";
import {
  DEMO_ACTIVITY,
  DEMO_ATTENTION,
  DEMO_ENTITIES,
  DEMO_KPIS,
  DEMO_RANKED,
  DEMO_SHARE,
  DEMO_TABLE_ROWS,
  DEMO_TREND,
  DEMO_WEEKLY_ACTIONS,
  type DemoTableRow,
} from "@/shared/lib/demo-data";
import { cn } from "@/shared/lib/utils";
import type { RegistryName } from "./registry";

export interface GalleryDemo {
  /** One-line caption rendered under the export name. */
  about: string;
  /** Full-width entry in the two-column gallery grid. */
  span?: "full";
  node: ReactNode;
}

/* ── Gallery chrome helpers ──────────────────────────────────────────── */

function DemoState({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 space-y-2", className)}>
      <p className="font-mono text-xs font-medium tracking-wider text-muted-foreground uppercase">
        {label}
      </p>
      {children}
    </div>
  );
}

function UtilRow({ code, output }: { code: string; output: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-dashed py-1.5 last:border-0">
      <code className="font-mono text-xs text-muted-foreground">{code}</code>
      <span className="font-mono text-xs font-medium tabular-nums">{output}</span>
    </div>
  );
}

/** For exports that only render inside another component's context. */
function ContextNote({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed bg-muted/30 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
      {children}
    </div>
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ── Derived fixtures (deterministic, from DEMO_*) ───────────────────── */

const STATUS_TO_BADGE: Record<DemoTableRow["status"], StatusBadgeStatus> = {
  active: "success",
  draft: "info",
  paused: "muted",
  failed: "destructive",
};

const TABLE_COLUMNS: ColumnDef<DemoTableRow, unknown>[] = [
  {
    accessorKey: "name",
    header: "Name",
    cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (
      <StatusBadge status={STATUS_TO_BADGE[row.original.status]} className="capitalize">
        {row.original.status}
      </StatusBadge>
    ),
  },
  { accessorKey: "owner", header: "Owner" },
  {
    accessorKey: "updated",
    header: "Updated",
    cell: ({ row }) => (
      <RelativeTime date={row.original.updated} className="text-muted-foreground" />
    ),
  },
];

// Chart-kit data is Record-shaped (StackedDatum); widen the typed fixtures once.
const TREND_ROWS: StackedDatum[] = DEMO_TREND.map((point) => ({ ...point }));
const SHARE_ROWS: StackedDatum[] = DEMO_SHARE.map((row) => ({ ...row }));

const TREND_SERIES: TrendSeries[] = [
  { key: "value", label: "Mentions" },
  { key: "previous", label: "Previous period", previous: true },
];

const ENTITY_TREND_SERIES: TrendSeries[] = [
  { key: "acme", label: "Acme", entityId: "acme" },
  { key: "globex", label: "Globex", entityId: "globex" },
  { key: "umbrella", label: "Umbrella", entityId: "umbrella" },
];

const COMPARISON_DATA: ComparisonDatum[] = DEMO_TREND.filter((_, index) => index % 4 === 0).map(
  (point) => ({ label: point.date, current: point.value, previous: point.previous }),
);

const RANKED_DATA = DEMO_RANKED.map((row) => ({
  id: row.entityId,
  label: row.label,
  value: row.value,
}));

const ANNOTATION_X = DEMO_TREND[14]?.date ?? "";

const STACK_ORDER_LABELS = computeStackOrder(SHARE_ROWS, DEMO_ENTITIES)
  .map((entity) => entity.label)
  .join(" → ");

const FOLDED = prepareStack(SHARE_ROWS, DEMO_ENTITIES, 4);
const FOLDED_OTHER_SAMPLE = FOLDED.data.at(-1)?.[OTHER_KEY];

const FAILED_RESULT: ActionResult<unknown> = {
  ok: false,
  error: "Could not save the workspace.",
  fieldErrors: {
    name: ["Name is required."],
    slug: ["This handle is already in use."],
  },
};

const KPI_PRIMARY = DEMO_KPIS[0];
const KPI_SECONDARY = DEMO_KPIS[1];

/* ── Stateful demo components ────────────────────────────────────────── */

function Bomb(): ReactNode {
  throw new Error("Demo render failure (thrown on purpose)");
}

function ErrorBoundaryDemo() {
  const [armed, setArmed] = useState(false);
  return (
    <ErrorBoundary
      fallback={({ error, reset }) => (
        <DefaultErrorFallback
          error={error}
          reset={() => {
            setArmed(false);
            reset();
          }}
        />
      )}
    >
      {armed ? (
        <Bomb />
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed p-4">
          <p className="text-sm text-muted-foreground">
            Healthy subtree. Throw to watch the boundary isolate the failure.
          </p>
          <Button variant="outline" size="sm" onClick={() => setArmed(true)}>
            Throw render error
          </Button>
        </div>
      )}
    </ErrorBoundary>
  );
}

function FieldErrorsProbe({ name }: { name: string }) {
  // The barrel hook under demo: reads fieldErrors from the nearest ActionForm.
  const errors = useActionFieldErrors(name);
  return (
    <UtilRow code={`useActionFieldErrors("${name}")`} output={JSON.stringify(errors ?? null)} />
  );
}

function NonceProbe() {
  // The barrel hook under demo: the CSP nonce ThemeProvider received (undefined in dev).
  const nonce = useNonce();
  return <UtilRow code="useNonce()" output={nonce ? `"${nonce}"` : "undefined (no CSP nonce)"} />;
}

/* ── The registry-keyed demo map ─────────────────────────────────────── */

export const DEMOS: Record<RegistryName, GalleryDemo> = {
  /* ── Shell ─────────────────────────────────────────────────────────── */

  HeaderAuthButton: {
    about: "Session-aware public-header CTA — live: pending ghost, then sign-in or dashboard.",
    node: (
      <div className="flex items-center gap-3">
        <HeaderAuthButton />
        <span className="text-xs text-muted-foreground">adapts to the real session</span>
      </div>
    ),
  },
  PageHeader: {
    about: "Page-level title + description + actions slot (Shell group).",
    node: (
      <PageHeader
        title="Dashboard"
        description="Demo data — swap the DEMO_* fixtures for your queries."
        actions={<Button size="sm">Primary action</Button>}
      />
    ),
  },
  SectionHeading: {
    about:
      "Small section label + optional right action; sets the rhythm between blocks within a page.",
    node: (
      <SectionHeading
        title="Visibility"
        action={
          <Button variant="outline" size="sm">
            Last 30 days
          </Button>
        }
      />
    ),
  },
  OrgSwitcher: {
    about: "Workspace dropdown; collapses to plain text for a single personal org.",
    node: (
      <div className="flex flex-col gap-4">
        <DemoState label="multiple workspaces">
          <OrgSwitcher
            orgs={[
              { id: "org_1", name: "Acme", slug: "acme", mode: "team" },
              { id: "org_2", name: "Globex", slug: "globex", mode: "team" },
            ]}
            activeSlug="acme"
          />
        </DemoState>
        <DemoState label="single personal org">
          <OrgSwitcher
            orgs={[{ id: "org_3", name: "Mara's workspace", slug: "mara", mode: "personal" }]}
            activeSlug="mara"
          />
        </DemoState>
      </div>
    ),
  },
  SidebarNav: {
    about: "Config-driven nav groups on sidebar tokens; active item follows the URL.",
    node: (
      <div className="max-w-60 overflow-hidden rounded-lg border bg-sidebar text-sidebar-foreground">
        <SidebarNav orgSlug="acme" />
      </div>
    ),
  },
  UserMenu: {
    about: "Avatar-initial trigger with account dropdown and sign-out.",
    node: (
      <div className="flex items-center gap-3">
        <UserMenu name="Mara Ellison" email="mara@acme.com" />
        <span className="text-xs text-muted-foreground">open for name, email, sign out</span>
      </div>
    ),
  },

  /* ── Data display ──────────────────────────────────────────────────── */

  DataTable: {
    about:
      "TanStack composition: sorting, global filter, column visibility, pagination, row actions, loading and empty states.",
    span: "full",
    node: (
      <div className="space-y-8">
        <DemoState label="default — sort, filter, toggle columns, paginate">
          <DataTable
            columns={TABLE_COLUMNS}
            data={DEMO_TABLE_ROWS}
            pageSize={5}
            searchPlaceholder="Filter prompt sets…"
            rowActions={(row) => (
              <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${row.name}`}>
                <MoreHorizontalIcon />
              </Button>
            )}
          />
        </DemoState>
        <div className="grid gap-8 lg:grid-cols-2">
          <DemoState label="loading">
            <DataTable columns={TABLE_COLUMNS} data={[]} loading pageSize={3} />
          </DemoState>
          <DemoState label="empty — with EmptyState slot">
            <DataTable
              columns={TABLE_COLUMNS}
              data={[]}
              empty={
                <EmptyState
                  title="No prompt sets yet"
                  description="Create your first prompt set to start tracking answers."
                  action={<Button size="sm">New prompt set</Button>}
                />
              }
            />
          </DemoState>
        </div>
      </div>
    ),
  },
  KpiCard: {
    about: "Number-first KPI: label, tabular value, DeltaBadge, sparkline slot.",
    node: (
      <div className="grid gap-4 sm:grid-cols-2">
        {DEMO_KPIS.slice(0, 2).map((kpi) => (
          <KpiCard
            key={kpi.label}
            label={kpi.label}
            value={kpi.value}
            delta={kpi.delta}
            sparkline={<Sparkline data={kpi.spark || []} className="h-full" />}
          />
        ))}
        <KpiCard label="Tracked sources" value="57" delta={{ text: "±0", direction: "flat" }} />
        <KpiCard label="No delta, no sparkline" value="8,212" />
      </div>
    ),
  },
  AttentionList: {
    about: "Severity dot + action link per item; quiet all-clear empty state.",
    node: (
      <div className="space-y-6">
        <DemoState label="one item per severity">
          <AttentionList items={DEMO_ATTENTION} />
        </DemoState>
        <DemoState label="empty — all clear">
          <AttentionList items={[]} />
        </DemoState>
      </div>
    ),
  },
  ActivityFeed: {
    about: "Who/what/when timeline with connector hairlines and hydration-safe stamps.",
    node: (
      <div className="space-y-6">
        <ActivityFeed items={DEMO_ACTIVITY.slice(0, 4)} />
        <DemoState label="empty">
          <ActivityFeed items={[]} />
        </DemoState>
      </div>
    ),
  },
  WeeklyActionPlanPreview: {
    about:
      "Preview card with 3-5 top action recommendations from signals (low vis, competitors, citations). Links to full plans.",
    node: (
      <div className="space-y-6">
        <DemoState label="preview (4 items)">
          <WeeklyActionPlanPreview items={DEMO_WEEKLY_ACTIONS} href="/app/acme/action-plans" />
        </DemoState>
        <DemoState label="empty state">
          <WeeklyActionPlanPreview items={[]} href="/app/acme/action-plans" />
        </DemoState>
      </div>
    ),
  },
  DetailShell: {
    about: "Detail-page scaffold: title/description/actions header, content slot, meta aside.",
    span: "full",
    node: (
      <DetailShell
        title="Brand visibility — weekly"
        description="Tracks Acme mentions across 57 sources, swept every Monday."
        actions={
          <>
            <Button variant="outline" size="sm">
              Export
            </Button>
            <Button size="sm">Run sweep</Button>
          </>
        }
        meta={
          <>
            <DetailMetaItem label="Status">
              <StatusBadge status="success">Active</StatusBadge>
            </DetailMetaItem>
            <DetailMetaItem label="Owner">Mara Ellison</DetailMetaItem>
            <DetailMetaItem label="Last run">
              <RelativeTime date={DEMO_ACTIVITY[0]?.when ?? new Date()} />
            </DetailMetaItem>
            <DetailMetaItem label="Prompt set id">
              <span className="inline-flex items-center gap-1 font-mono text-xs">
                ps_8f2k1
                <CopyButton value="ps_8f2k1" />
              </span>
            </DetailMetaItem>
          </>
        }
      >
        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="answers">Answers</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="mt-4">
            <ChartFrame
              title="Mentions"
              value="12,480"
              delta={{ text: "+12.4%", direction: "up" }}
              size="sm"
            >
              <TrendLine data={TREND_ROWS} series={TREND_SERIES} />
            </ChartFrame>
          </TabsContent>
          <TabsContent value="answers" className="mt-4">
            <EmptyState
              title="No answers captured yet"
              description="The next sweep fills this tab."
            />
          </TabsContent>
          <TabsContent value="settings" className="mt-4">
            <EmptyState title="Settings live in the workspace demo" />
          </TabsContent>
        </Tabs>
      </DetailShell>
    ),
  },
  DetailMetaItem: {
    about: "Label/value fact for the DetailShell meta aside.",
    node: (
      <div className="max-w-56 space-y-4">
        <DetailMetaItem label="Role">
          <span className="text-sm font-medium">Owner</span>
        </DetailMetaItem>
        <DetailMetaItem label="Created">
          <RelativeTime date={DEMO_ACTIVITY.at(-1)?.when ?? new Date()} />
        </DetailMetaItem>
        <DetailMetaItem label="Region">eu-central</DetailMetaItem>
      </div>
    ),
  },
  EmptyState: {
    about: "Dashed hairline empty state that names the action (§6.6).",
    node: (
      <EmptyState
        icon={<InboxIcon />}
        title="No competitors tracked"
        description="Add a competitor to start comparing share of voice."
        action={
          <>
            <Button size="sm">Add competitor</Button>
            <Button variant="ghost" size="sm">
              Learn more
            </Button>
          </>
        }
      />
    ),
  },
  StatusBadge: {
    about: "Status enum → token tint (success / warning / destructive / muted / info).",
    node: (
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status="success">Active</StatusBadge>
        <StatusBadge status="warning">Degraded</StatusBadge>
        <StatusBadge status="destructive">Failed</StatusBadge>
        <StatusBadge status="muted">Paused</StatusBadge>
        <StatusBadge status="info">Draft</StatusBadge>
      </div>
    ),
  },
  CopyButton: {
    about: "Clipboard button with transient check feedback.",
    node: (
      <div className="inline-flex items-center gap-1 rounded-md border bg-muted/40 py-1 pr-1 pl-3">
        <code className="font-mono text-xs">bunx shadcn@latest add button</code>
        <CopyButton value="bunx shadcn@latest add button" />
      </div>
    ),
  },
  RelativeTime: {
    about:
      "Hydration-safe: deterministic absolute first paint, relative after mount, absolute in title.",
    node: (
      <div>
        {DEMO_ACTIVITY.slice(0, 3).map((item) => (
          <UtilRow
            key={item.what}
            code={item.when.toISOString()}
            output={<RelativeTime date={item.when} />}
          />
        ))}
      </div>
    ),
  },

  /* ── Charts (§5 kit) ───────────────────────────────────────────────── */

  ChartFrame: {
    about:
      "Number first, chart second: headline value + delta header; sm/md/lg heights; skeleton and empty states.",
    node: (
      <div className="space-y-6">
        <ChartFrame
          title="Total mentions"
          value="12,480"
          delta={{ text: "+12.4%", direction: "up" }}
          size="sm"
        >
          <TrendLine data={TREND_ROWS} series={TREND_SERIES} />
        </ChartFrame>
        <div className="grid gap-6 sm:grid-cols-2">
          <DemoState label="loading">
            <ChartFrame title="Total mentions" size="sm" loading>
              <span />
            </ChartFrame>
          </DemoState>
          <DemoState label="empty — names the action">
            <ChartFrame
              title="Total mentions"
              size="sm"
              empty={{ message: "Add your first query → /monitor to populate mentions." }}
            >
              <span />
            </ChartFrame>
          </DemoState>
        </div>
      </div>
    ),
  },
  DeltaBadge: {
    about: "Tabular delta chip: up → success, down → destructive, flat → muted.",
    node: (
      <div className="flex flex-wrap items-center gap-2">
        <DeltaBadge text="+12.4%" direction="up" />
        <DeltaBadge text="−4.2pt" direction="down" />
        <DeltaBadge text="±0%" direction="flat" />
      </div>
    ),
  },
  TrendLine: {
    about:
      "Single or multi series; previous period always muted dashed; legend only beyond 2 series; entity series use identity colors.",
    span: "full",
    node: (
      <div className="grid gap-6 lg:grid-cols-2">
        <DemoState label="current vs previous (no legend at 2 series)">
          <ChartFrame title="Mentions" value="12,480" delta={{ text: "+12.4%", direction: "up" }}>
            <TrendLine data={TREND_ROWS} series={TREND_SERIES} />
          </ChartFrame>
        </DemoState>
        <DemoState label="entity comparison (identity colors + legend)">
          <ChartFrame title="Mentions by competitor">
            <TrendLine data={SHARE_ROWS} series={ENTITY_TREND_SERIES} />
          </ChartFrame>
        </DemoState>
      </div>
    ),
  },
  StackedSeries: {
    about:
      "Share-composition hero: stack order computed once per view, click-to-toggle legend chips, normalized or absolute (§6.7).",
    span: "full",
    node: (
      <div className="grid gap-6 lg:grid-cols-2">
        <DemoState label="normalized 100% area — share of voice">
          <ChartFrame title="Share of voice" size="lg">
            <StackedSeries
              data={SHARE_ROWS}
              entities={DEMO_ENTITIES}
              mode="area"
              valueMode="normalized"
            />
          </ChartFrame>
        </DemoState>
        <DemoState label="absolute bars — daily volume">
          <ChartFrame title="Mentions by competitor" size="lg">
            <StackedSeries
              data={SHARE_ROWS}
              entities={DEMO_ENTITIES}
              mode="bar"
              valueMode="absolute"
            />
          </ChartFrame>
        </DemoState>
      </div>
    ),
  },
  ComparisonBars: {
    about: "Period comparison: previous always muted, current on --chart-1, zero baseline.",
    node: (
      <ChartFrame title="Weekly mentions vs previous period" size="sm">
        <ComparisonBars data={COMPARISON_DATA} />
      </ChartFrame>
    ),
  },
  RankedBars: {
    about:
      "Ranked snapshot, horizontal, entity identity colors, value labels at the bar end. AEO: supports `mentioned` for success/muted coloring on model data from visibility runs.",
    node: (
      <div className="grid gap-4">
        <ChartFrame title="Mentions by competitor — last 30 days" size="md">
          <RankedBars data={RANKED_DATA} valueLabel="Mentions" />
        </ChartFrame>
        <DemoState label="AEO model visibility (color by owned/missing)">
          <ChartFrame title="Model mentions — latest run" size="sm">
            <RankedBars
              data={[
                { id: "gpt-4o", label: "gpt-4o", value: 100, mentioned: true },
                {
                  id: "claude-3-5-sonnet",
                  label: "claude-3-5-sonnet",
                  value: 100,
                  mentioned: true,
                },
                { id: "gemini-1.5-pro", label: "gemini-1.5-pro", value: 100, mentioned: false },
                { id: "perplexity-sonar", label: "perplexity-sonar", value: 100, mentioned: true },
              ]}
              valueLabel="Mentioned"
              valueFormatter={(v) => (v > 0 ? "Yes" : "No")}
            />
          </ChartFrame>
        </DemoState>
        <DemoState label="graceful [] / null / 0 rows (direct pass to RankedBars)">
          <RankedBars data={[]} valueLabel="Mentions" />
        </DemoState>
      </div>
    ),
  },
  Sparkline: {
    about:
      "Axis-free micro trend (32–40px): positional chart-1 default, entity identity color, explicit override.",
    node: (
      <div className="grid max-w-sm gap-3">
        <DemoState label="default (--chart-1)">
          <Sparkline data={KPI_PRIMARY?.spark ?? []} />
        </DemoState>
        <DemoState label='entityId="globex" (identity color)'>
          <Sparkline data={KPI_SECONDARY?.spark ?? []} entityId="globex" />
        </DemoState>
        <DemoState label='color="var(--chart-3)"'>
          <Sparkline data={KPI_PRIMARY?.spark ?? []} color="var(--chart-3)" />
        </DemoState>
        <DemoState label="graceful empty [] / null (no crash, preserves space)">
          <Sparkline data={[]} />
          <Sparkline data={null} height={32} />
        </DemoState>
      </div>
    ),
  },
  VersionAnnotation: {
    about:
      "Binding honesty rule §6.3: model/prompt-version changes render as muted dashed verticals on tracking series.",
    node: (
      <ChartFrame title="Mentions — prompt v3 shipped mid-range" size="sm">
        <TrendLine data={TREND_ROWS} series={{ key: "value", label: "Mentions" }}>
          <VersionAnnotation x={ANNOTATION_X} label="v3 prompt" />
        </TrendLine>
      </ChartFrame>
    ),
  },
  ChartContainer: {
    about: "Vendored shadcn chart shell (config → CSS vars, ResponsiveContainer).",
    node: (
      <ContextNote>
        Exercised live inside every kit chart on this page — it hosts each recharts chart above. No
        standalone render: it requires a recharts child, and recharts imports are restricted to
        shared/components/charts (§5: features chart only through the kit).
      </ContextNote>
    ),
  },
  ChartTooltip: {
    about: "Vendored recharts Tooltip binding used by every kit chart.",
    node: (
      <ContextNote>
        Hover any chart above: the one themed tooltip (card surface, date header, per-series rows)
        is this primitive + ChartTooltipContent. Context-bound, so no standalone render.
      </ContextNote>
    ),
  },
  ChartTooltipContent: {
    about: "The single themed tooltip body (§5): card surface, indicator swatches, tabular values.",
    node: (
      <ContextNote>
        Rendered on hover inside every kit chart above. It reads the ChartContainer context, so it
        cannot mount outside a chart.
      </ContextNote>
    ),
  },
  ChartLegend: {
    about: "Vendored recharts Legend binding (kit charts use LegendChips instead).",
    node: (
      <ContextNote>
        Available for custom in-kit compositions; the kit's own charts render their click-to-toggle
        legend chips (see StackedSeries). Context-bound: needs a recharts chart parent.
      </ContextNote>
    ),
  },
  ChartLegendContent: {
    about: "Themed legend body paired with ChartLegend.",
    node: (
      <ContextNote>
        Paired with ChartLegend inside a ChartContainer; the StackedSeries and multi-series
        TrendLine demos above show the kit's legend treatment.
      </ContextNote>
    ),
  },
  ChartStyle: {
    about: "Emits per-chart CSS color variables from a ChartConfig.",
    node: (
      <ContextNote>
        Mounted automatically by ChartContainer for every chart on this page; it writes the
        --color-* custom properties each series reads.
      </ContextNote>
    ),
  },
  entityColor: {
    about:
      "Entity → stable identity color: explicit stored color, else hash(entityId) % 12 → var(--cat-n).",
    node: (
      <ul className="space-y-0.5">
        {DEMO_ENTITIES.map((entity) => (
          <li
            key={entity.id}
            className="flex items-center gap-2 border-b border-dashed py-1.5 font-mono text-xs last:border-0"
          >
            <span
              aria-hidden="true"
              className="size-3.5 shrink-0 rounded-full border"
              style={{ backgroundColor: entityColor(entity.id) }}
            />
            <code className="text-muted-foreground">entityColor("{entity.id}")</code>
            <span className="ml-auto font-medium">{entityColor(entity.id)}</span>
          </li>
        ))}
      </ul>
    ),
  },
  chipStyle: {
    about:
      "Record-tag chips: cat-n at ~12% alpha background + cat-n text, agreeing with chart colors.",
    node: (
      <div className="flex flex-wrap gap-1.5">
        {DEMO_ENTITIES.map((entity) => (
          <span
            key={entity.id}
            style={chipStyle(entity.id)}
            className="rounded-md px-2 py-0.5 text-xs font-medium"
          >
            {entity.label}
          </span>
        ))}
      </div>
    ),
  },
  chipStyleForColor: {
    about: "Chip style from an already-resolved color (e.g. an entity's stored color).",
    node: (
      <div className="flex flex-wrap gap-1.5">
        <span
          style={chipStyleForColor("var(--cat-5)")}
          className="rounded-md px-2 py-0.5 text-xs font-medium"
        >
          stored var(--cat-5)
        </span>
        <span
          style={chipStyleForColor("var(--chart-3)")}
          className="rounded-md px-2 py-0.5 text-xs font-medium"
        >
          positional var(--chart-3)
        </span>
      </div>
    ),
  },
  mentionColor: {
    about:
      "AEO: success (green) for owned/mentioned (in LLM answer) vs muted for missing. Pairs with RankedBars `mentioned` flag on real visibility run model data.",
    node: (
      <div className="flex flex-wrap gap-3 text-sm">
        <div className="flex items-center gap-2">
          <span
            className="inline-block size-3 rounded"
            style={{ backgroundColor: "var(--success)" }}
          />
          <code>mentionColor(true)</code> <span className="text-muted-foreground">— owned</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block size-3 rounded bg-muted-foreground" />
          <code>mentionColor(false)</code> <span className="text-muted-foreground">— missing</span>
        </div>
        <div className="w-full text-xs text-muted-foreground">
          Use on model bars from RunResult[] or aeoLlmResponses to color owned vs missing
          visibility.
        </div>
      </div>
    ),
  },
  catIndex: {
    about: "Deterministic 1-based index into the 12-step categorical ramp.",
    node: (
      <div>
        {DEMO_ENTITIES.slice(0, 4).map((entity) => (
          <UtilRow key={entity.id} code={`catIndex("${entity.id}")`} output={catIndex(entity.id)} />
        ))}
      </div>
    ),
  },
  fnv1a: {
    about: "FNV-1a string hash behind the entity-color resolver.",
    node: (
      <div>
        <UtilRow code='fnv1a("acme")' output={fnv1a("acme")} />
        <UtilRow code='fnv1a("globex")' output={fnv1a("globex")} />
        <UtilRow code='fnv1a("")' output={fnv1a("")} />
      </div>
    ),
  },
  CAT_COUNT: {
    about: "Size of the categorical identity ramp (--cat-1..12).",
    node: <UtilRow code="CAT_COUNT" output={CAT_COUNT} />,
  },
  formatCompact: {
    about: "Compact value formatting per §5 (1.2k, 2.4M).",
    node: (
      <div>
        <UtilRow code="formatCompact(942)" output={formatCompact(942)} />
        <UtilRow code="formatCompact(1234)" output={formatCompact(1234)} />
        <UtilRow code="formatCompact(2_400_000)" output={formatCompact(2_400_000)} />
      </div>
    ),
  },
  formatPercent: {
    about: "Ratio → whole percent.",
    node: (
      <div>
        <UtilRow code="formatPercent(0.342)" output={formatPercent(0.342)} />
        <UtilRow code="formatPercent(1)" output={formatPercent(1)} />
      </div>
    ),
  },
  formatDateShort: {
    about: 'Compact date ("Mar 4") for headers and tooltips.',
    node: <UtilRow code='formatDateShort("2026-03-04")' output={formatDateShort("2026-03-04")} />,
  },
  formatDateTick: {
    about: "Tick-safe x formatter: date-like values compact, category labels pass through.",
    node: (
      <div>
        <UtilRow code='formatDateTick("2026-03-04")' output={formatDateTick("2026-03-04")} />
        <UtilRow code='formatDateTick("Week 12")' output={formatDateTick("Week 12")} />
      </div>
    ),
  },
  formatDelta: {
    about: "current vs previous → { text, direction } for DeltaBadge.",
    node: (
      <div>
        <UtilRow code="formatDelta(1380, 1210)" output={JSON.stringify(formatDelta(1380, 1210))} />
        <UtilRow code="formatDelta(870, 1100)" output={JSON.stringify(formatDelta(870, 1100))} />
        <UtilRow code="formatDelta(57, 57)" output={JSON.stringify(formatDelta(57, 57))} />
      </div>
    ),
  },
  averageByEntity: {
    about: "Average value per entity over the range — the stack-order input.",
    node: (
      <div>
        {[...averageByEntity(SHARE_ROWS, DEMO_ENTITIES).entries()].map(([id, avg]) => (
          <UtilRow key={id} code={`avg("${id}")`} output={formatCompact(avg)} />
        ))}
      </div>
    ),
  },
  computeStackOrder: {
    about:
      "§6.7: order computed ONCE per view — average descending, stable ties, never reshuffled per bucket.",
    node: <UtilRow code="computeStackOrder(DEMO_SHARE, entities)" output={STACK_ORDER_LABELS} />,
  },
  prepareStack: {
    about: "Orders the stack and folds overflow entities into the muted Other band.",
    node: (
      <div>
        <UtilRow
          code="prepareStack(DEMO_SHARE, entities, 4).series"
          output={FOLDED.series.map((entity) => entity.id).join(", ")}
        />
        <UtilRow code="…hasOther" output={String(FOLDED.hasOther)} />
        <UtilRow code={`…data.at(-1)["${OTHER_KEY}"]`} output={String(FOLDED_OTHER_SAMPLE)} />
      </div>
    ),
  },
  MAX_VISIBLE_ENTITIES: {
    about: "§6.7 cap: beyond this, the smallest entities aggregate into Other.",
    node: <UtilRow code="MAX_VISIBLE_ENTITIES" output={MAX_VISIBLE_ENTITIES} />,
  },
  OTHER_KEY: {
    about: "Reserved data key for the aggregated Other band.",
    node: <UtilRow code="OTHER_KEY" output={`"${OTHER_KEY}"`} />,
  },

  /* ── Forms & actions ───────────────────────────────────────────────── */

  ActionForm: {
    about:
      "Bound to the orgAction ActionResult: root error banner on top, fieldErrors to child fields via context.",
    node: (
      <div className="space-y-6">
        <DemoState label="failed result — root + field errors from the server">
          <ActionForm result={FAILED_RESULT} onSubmit={(event) => event.preventDefault()}>
            <TextField name="name" label="Workspace name" placeholder="Acme" />
            <SlugInput name="slug" defaultValue="Acme HQ" prefix="app.example.com/" />
            <SubmitButton>Save workspace</SubmitButton>
          </ActionForm>
        </DemoState>
      </div>
    ),
  },
  ActionFormRootError: {
    about: "The root (non-field) error banner, for custom placement.",
    node: <ActionFormRootError result={FAILED_RESULT} />,
  },
  useActionFieldErrors: {
    about: "Hook: field components read server fieldErrors from the nearest ActionForm by name.",
    node: (
      <ActionForm result={FAILED_RESULT} onSubmit={(event) => event.preventDefault()}>
        <FieldErrorsProbe name="slug" />
        <FieldErrorsProbe name="email" />
      </ActionForm>
    ),
  },
  TextField: {
    about: "Labelled input with description and error list.",
    node: (
      <div className="max-w-sm space-y-5">
        <TextField
          name="workspace"
          label="Workspace name"
          placeholder="Acme"
          description="Shown in the sidebar and invites."
        />
        <TextField
          name="email"
          label="Email"
          defaultValue="mara@acme"
          error={["Enter a valid email address."]}
        />
        <TextField name="locked" label="Disabled" defaultValue="Read only" disabled />
      </div>
    ),
  },
  TextareaField: {
    about: "Labelled textarea with description and error list.",
    node: (
      <div className="max-w-sm space-y-5">
        <TextareaField
          name="prompt"
          label="Prompt"
          placeholder="What are the best workflow automation tools?"
          description="One question per line."
        />
        <TextareaField name="empty-prompt" label="With error" error={["Prompt cannot be empty."]} />
      </div>
    ),
  },
  SelectField: {
    about: "Labelled select with typed options.",
    node: (
      <div className="max-w-sm space-y-5">
        <SelectField
          name="schedule"
          label="Tracking schedule"
          placeholder="Pick a cadence"
          description="How often sources are swept."
          options={[
            { value: "daily", label: "Daily" },
            { value: "weekly", label: "Weekly" },
            { value: "monthly", label: "Monthly", disabled: true },
          ]}
        />
        <SelectField
          name="region"
          label="With error"
          placeholder="Pick a region"
          options={[{ value: "eu", label: "EU" }]}
          error={["Pick a region to continue."]}
        />
      </div>
    ),
  },
  SwitchField: {
    about: "Labelled switch row: text left, control right.",
    node: (
      <div className="max-w-sm space-y-5">
        <SwitchField
          name="weekly-digest"
          label="Weekly digest"
          description="One email summarizing visibility changes."
          defaultChecked
        />
        <SwitchField name="beta" label="Beta features" description="Disabled control." disabled />
      </div>
    ),
  },
  SlugInput: {
    about: "Live normalized preview; submits raw text, server slugifies identically.",
    node: (
      <div className="max-w-sm">
        <SlugInput defaultValue="Acme HQ" prefix="app.apsolut-starter.dev/" />
      </div>
    ),
  },
  SubmitButton: {
    about: "Pending via useFormStatus — submit to watch the spinner (demo action sleeps 1.2s).",
    node: (
      <form
        action={async () => {
          await delay(1200);
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <SubmitButton>Save changes</SubmitButton>
        <SubmitButton variant="outline" disabled>
          Disabled
        </SubmitButton>
      </form>
    ),
  },
  ConfirmDialog: {
    about: "Destructive confirmation: awaited onConfirm with pending spinner; closes on success.",
    node: (
      <ConfirmDialog
        title="Delete prompt set?"
        description="“Pricing questions” and its 124 captured answers will be removed. This cannot be undone."
        confirmLabel="Delete"
        onConfirm={() => delay(900)}
      >
        <Button variant="destructive" size="sm">
          Delete prompt set
        </Button>
      </ConfirmDialog>
    ),
  },
  TypeToConfirmDialog: {
    about:
      "Stronger destructive confirmation: must TYPE the exact value (e.g. workspace handle) to enable the action. Covers empty, mismatch (aria-invalid), matched, pending, success close, error stay-open. Best practice for dashboard danger zones.",
    node: (
      <div className="flex flex-wrap gap-3">
        <TypeToConfirmDialog
          title="Delete workspace?"
          description="This will permanently remove the workspace and all its data (notes, chat, exports)."
          confirmationValue="acme-hq"
          confirmationLabel={
            <>
              Type <code className="font-mono text-foreground">acme-hq</code> to confirm
            </>
          }
          confirmLabel="Delete workspace"
          onConfirm={() => delay(800)}
        >
          <Button variant="destructive" size="sm">
            Delete workspace (type-to-confirm)
          </Button>
        </TypeToConfirmDialog>

        {/* Simulated states for gallery (the real dialog is interactive) */}
        <div className="text-xs text-muted-foreground self-center">
          (Interactive: empty / mismatch / matched / pending states inside dialog)
        </div>
      </div>
    ),
  },

  /* ── Feedback & state ──────────────────────────────────────────────── */

  toastResult: {
    about: "ActionResult → sonner toast; returns a type guard for branching.",
    node: (
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => toastResult({ ok: true, data: null }, "Workspace renamed.")}
        >
          Success toast
        </Button>
        <Button variant="outline" size="sm" onClick={() => toastResult(FAILED_RESULT)}>
          Error toast (first field error as detail)
        </Button>
      </div>
    ),
  },
  ErrorBoundary: {
    about: "Isolates a failing client widget; render-prop fallback receives error + reset.",
    node: <ErrorBoundaryDemo />,
  },
  DefaultErrorFallback: {
    about: "The shared fallback body — also reused inside route error.tsx files.",
    node: <DefaultErrorFallback error={new Error("Chart data failed to load.")} />,
  },
  TableSkeleton: {
    about: "Loading preset mirroring the DataTable layout.",
    node: <TableSkeleton rows={3} columns={4} />,
  },
  CardGridSkeleton: {
    about: "Loading preset for a KPI/card grid.",
    node: <CardGridSkeleton cards={2} className="lg:grid-cols-2" />,
  },
  DetailSkeleton: {
    about: "Loading preset for a detail page: header, content, meta aside.",
    span: "full",
    node: <DetailSkeleton />,
  },
  Spinner: {
    about: "Inline loading indicator; sized via className, inherits currentColor.",
    node: (
      <div className="flex items-center gap-6 text-muted-foreground">
        <Spinner className="size-3.5" />
        <Spinner />
        <Spinner className="size-6" />
        <Button size="sm" disabled>
          <Spinner className="size-3.5" />
          Saving…
        </Button>
      </div>
    ),
  },

  /* ── Settings ──────────────────────────────────────────────────────── */

  SettingsSection: {
    about: "Settings card: title + description header, rows inside.",
    node: (
      <SettingsSection title="Notifications" description="What the workspace emails you about.">
        <SettingsRow label="Weekly digest" description="Visibility summary every Monday.">
          <Switch defaultChecked aria-label="Weekly digest" />
        </SettingsRow>
        <SettingsRow label="Sweep failures" description="Alert when a tracking run errors.">
          <Switch aria-label="Sweep failures" />
        </SettingsRow>
        <SettingsRow label="Danger zone" description="Delete this workspace and all its data.">
          <Button variant="destructive" size="sm">
            Delete workspace
          </Button>
        </SettingsRow>
      </SettingsSection>
    ),
  },
  SettingsRow: {
    about: "Label + description left, control slot right, hairline between siblings.",
    node: (
      <div className="rounded-lg border bg-card p-4 text-card-foreground">
        <SettingsRow label="Workspace name" description="Shown in the sidebar and invites.">
          <Button variant="outline" size="sm">
            Rename
          </Button>
        </SettingsRow>
        <SettingsRow label="Public profile">
          <Switch aria-label="Public profile" />
        </SettingsRow>
      </div>
    ),
  },

  /* ── Theme ─────────────────────────────────────────────────────────── */

  ThemeProvider: {
    about: "next-themes (class strategy) for the mode axis; theme axis is SSR via cookie.",
    node: (
      <ContextNote>
        Mounted once in the root layout — it powers the mode half of this page's toolbar and the
        ModeToggle below. No standalone render: nesting a second provider would fight the real one.
      </ContextNote>
    ),
  },
  ThemeSwitcher: {
    about:
      "Settings control for the theme axis — PERSISTS via cookie + server action (the toolbar above is local-only).",
    span: "full",
    node: <ThemeSwitcher current="signal" />,
  },
  ModeToggle: {
    about: "Topbar light/dark toggle (live — flips this page).",
    node: (
      <div className="flex items-center gap-3">
        <ModeToggle />
        <span className="text-xs text-muted-foreground">
          toggles the .dark class via next-themes
        </span>
      </div>
    ),
  },
  useNonce: {
    about:
      "Hook: exposes the CSP nonce ThemeProvider received, for inline style/script tags (charts use it).",
    node: <NonceProbe />,
  },

  /* ── Marketing ─────────────────────────────────────────────────────── */

  Hero: {
    about:
      "Display heading (600 / tight tracking), CTA pair, full-width below slot wired to a live BrowserFrame.",
    span: "full",
    node: (
      <Hero
        className="gap-10 px-4 pt-10 pb-4 sm:pt-12"
        eyebrow={
          <Eyebrow number={1} label="Marketing" sublabel="Hero" className="justify-center" />
        }
        heading="Know what the models say about you"
        subline="Track your brand across AI answers, benchmark against competitors, and catch visibility drops before customers do."
        primaryCta={<Button size="lg">Start tracking</Button>}
        secondaryCta={
          <Button size="lg" variant="outline">
            View live demo
          </Button>
        }
        below={
          <BrowserFrame>
            <div className="grid gap-4 p-6 sm:grid-cols-2">
              {DEMO_KPIS.slice(0, 2).map((kpi) => (
                <KpiCard
                  key={kpi.label}
                  label={kpi.label}
                  value={kpi.value}
                  delta={kpi.delta}
                  sparkline={<Sparkline data={kpi.spark || []} className="h-full" />}
                />
              ))}
            </div>
          </BrowserFrame>
        }
      />
    ),
  },
  Eyebrow: {
    about: 'Numbered Attio-style overline: "[01] label / sublabel", mono.',
    node: (
      <div className="space-y-3">
        <Eyebrow number={1} label="Tracking" sublabel="See every answer" />
        <Eyebrow number="07" label="Security" />
        <Eyebrow label="No index" sublabel="Label only" />
      </div>
    ),
  },
  BentoGrid: {
    about: "1 → 2 → 3 column feature grid, 20px gaps.",
    span: "full",
    node: (
      <BentoGrid>
        <BentoCard
          icon={<ZapIcon />}
          title="Daily sweeps"
          description="Every tracked prompt re-asked across 57 sources, every day."
        />
        <BentoCard
          icon={<GaugeIcon />}
          title="Share of voice"
          description="Your slice of every answer, benchmarked against competitors."
          visual={
            <div className="flex flex-wrap gap-1.5">
              {DEMO_ENTITIES.slice(0, 4).map((entity) => (
                <span
                  key={entity.id}
                  style={chipStyle(entity.id)}
                  className="rounded-md px-2 py-0.5 text-xs font-medium"
                >
                  {entity.label}
                </span>
              ))}
            </div>
          }
        />
        <BentoCard
          span="wide"
          icon={<ShieldCheckIcon />}
          title="Honest charts by construction"
          description="Zero baselines, version annotations, no dual axes — the chart kit enforces the measurement rules."
          visual={
            <div className="h-24">
              <TrendLine
                data={TREND_ROWS}
                series={{ key: "value", label: "Mentions" }}
                className="h-24"
              />
            </div>
          }
        />
      </BentoGrid>
    ),
  },
  BentoCard: {
    about:
      "Bento tile: icon chip, title, description, bottom-pinned visual slot; span variants default/wide/full.",
    node: (
      <BentoCard
        icon={<InboxIcon />}
        title="Attention inbox"
        description="Everything that needs a human, one quiet list."
        visual={<StatusBadge status="warning">2 sources degraded</StatusBadge>}
      />
    ),
  },
  BrowserFrame: {
    about:
      "Fake browser chrome around LIVE Tier-2 components with sample data — never screenshots.",
    node: (
      <BrowserFrame url="app.apsolut-starter.dev/acme">
        <div className="p-4">
          <AttentionList items={DEMO_ATTENTION.slice(0, 2)} />
        </div>
      </BrowserFrame>
    ),
  },
  LogoRow: {
    about: "Muted monochrome text wordmarks with optional mono overline.",
    node: (
      <LogoRow
        label="Built with the kit"
        logos={["Fieldnote", "Brightline", "Kanso", "Verdant", "Northbeam"]}
      />
    ),
  },
  StatBlock: {
    about: "Hairline-top counters: tabular display values, quiet descriptors.",
    span: "full",
    node: (
      <StatBlock
        stats={[
          { value: "57", label: "Sources tracked", description: "Across 4 model providers." },
          { value: "12,480", label: "Answers captured", description: "In the last 30 days." },
          {
            value: "~15 min",
            label: "To first insight",
            description: "From sign-up to dashboard.",
          },
        ]}
      />
    ),
  },
  PullQuote: {
    about: "Centered testimonial with initials-disc fallback attribution.",
    node: (
      <PullQuote
        quote="We stopped guessing what ChatGPT says about us. Now we watch it move, week by week."
        name="Lena Hoffmann"
        byline="VP Marketing, Fieldnote"
      />
    ),
  },
  CTASection: {
    about: "Closing CTA panel: primary + secondary buttons, tertiary text link.",
    span: "full",
    node: (
      <CTASection
        heading="Start tracking your AI visibility"
        description="Free and open source. Run it on your own infrastructure."
        primary={<Button size="lg">Create workspace</Button>}
        secondary={
          <Button size="lg" variant="outline">
            Talk to us
          </Button>
        }
        tertiary={
          <a className="underline underline-offset-4 hover:text-foreground" href="#Hero">
            Or scroll back to the hero demo
          </a>
        }
      />
    ),
  },
};
