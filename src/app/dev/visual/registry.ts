/**
 * Gallery registry (design-system §9.3): the single name list the /dev/visual
 * page renders from and the gallery-completeness test checks against.
 *
 * Contract: every RUNTIME export of the master barrel
 * (src/shared/components/index.ts) appears here exactly once, grouped by the
 * §7 component-inventory group. Type-only exports carry no runtime value and
 * are intentionally absent. Adding a barrel export without a registry entry
 * (and a matching demo in ./demos.tsx) fails CI.
 */

export const REGISTRY = [
  {
    group: "Shell",
    tier: "Tier 2",
    names: [
      "HeaderAuthButton",
      "OrgSwitcher",
      "PageHeader",
      "SectionHeading",
      "SidebarNav",
      "UserMenu",
    ],
  },
  {
    group: "Data display",
    tier: "Tier 2",
    names: [
      "DataTable",
      "KpiCard",
      "AttentionList",
      "ActivityFeed",
      "DetailShell",
      "DetailMetaItem",
      "EmptyState",
      "StatusBadge",
      "CopyButton",
      "RelativeTime",
      "WeeklyActionPlanPreview",
    ],
  },
  {
    group: "Charts",
    tier: "Tier 2 · §5 kit",
    names: [
      "ChartFrame",
      "DeltaBadge",
      "TrendLine",
      "StackedSeries",
      "ComparisonBars",
      "RankedBars",
      "Sparkline",
      "VersionAnnotation",
      "ChartContainer",
      "ChartTooltip",
      "ChartTooltipContent",
      "ChartLegend",
      "ChartLegendContent",
      "ChartStyle",
      "entityColor",
      "chipStyle",
      "chipStyleForColor",
      "catIndex",
      "fnv1a",
      "mentionColor",
      "CAT_COUNT",
      "formatCompact",
      "formatPercent",
      "formatDateShort",
      "formatDateTick",
      "formatDelta",
      "averageByEntity",
      "computeStackOrder",
      "prepareStack",
      "MAX_VISIBLE_ENTITIES",
      "OTHER_KEY",
    ],
  },
  {
    group: "Forms & actions",
    tier: "Tier 2",
    names: [
      "ActionForm",
      "ActionFormRootError",
      "useActionFieldErrors",
      "TextField",
      "TextareaField",
      "SelectField",
      "SwitchField",
      "SlugInput",
      "SubmitButton",
      "ConfirmDialog",
      "TypeToConfirmDialog",
    ],
  },
  {
    group: "Feedback & state",
    tier: "Tier 2",
    names: [
      "toastResult",
      "ErrorBoundary",
      "DefaultErrorFallback",
      "TableSkeleton",
      "CardGridSkeleton",
      "DetailSkeleton",
      "Spinner",
    ],
  },
  {
    group: "Settings",
    tier: "Tier 2",
    names: ["SettingsSection", "SettingsRow"],
  },
  {
    group: "Theme",
    tier: "Tier 2",
    names: ["ThemeProvider", "ThemeSwitcher", "ModeToggle", "useNonce"],
  },
  {
    group: "Marketing",
    tier: "Tier 2 · Phase 9",
    names: [
      "Hero",
      "Eyebrow",
      "BentoGrid",
      "BentoCard",
      "BrowserFrame",
      "LogoRow",
      "StatBlock",
      "PullQuote",
      "CTASection",
    ],
  },
] as const;

/** Union of every registered export name — DEMOS is keyed by this. */
export type RegistryName = (typeof REGISTRY)[number]["names"][number];

/** Flat name list for the completeness test. */
export const REGISTRY_NAMES: readonly string[] = REGISTRY.flatMap((group) => [...group.names]);
