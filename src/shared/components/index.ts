/**
 * Tier-2 master barrel (design-system §7/§8): every shared composition is
 * exported here, and every export must have a /dev/visual gallery entry
 * (CI-enforced). Tier-1 primitives in ./ui are intentionally NOT re-exported —
 * import them directly from "@/shared/components/ui/<name>".
 */

// Shell
export * from "./app-shell/header-auth-button";
export * from "./app-shell/org-switcher";
export * from "./app-shell/page-header";
export * from "./app-shell/section-heading";
export * from "./app-shell/sidebar-nav";
export * from "./app-shell/user-menu";

// Charts (§5 kit)
export * from "./charts";

// Data display
export * from "./data-display/activity-feed";
export * from "./data-display/attention-list";
export * from "./data-display/copy-button";
export * from "./data-display/data-table";
export * from "./data-display/detail-shell";
export * from "./data-display/empty-state";
export * from "./data-display/kpi-card";
export * from "./data-display/relative-time";
export * from "./data-display/status-badge";
export * from "./data-display/weekly-action-plan-preview";
// Feedback & state
export * from "./feedback/error-boundary";
export * from "./feedback/skeletons";
export * from "./feedback/spinner";
export * from "./feedback/toasts";
// Forms & actions
export * from "./forms/action-form";
export * from "./forms/confirm-dialog";
export * from "./forms/select-field";
export * from "./forms/slug-input";
export * from "./forms/submit-button";
export * from "./forms/switch-field";
export * from "./forms/text-field";
export * from "./forms/textarea-field";
export * from "./forms/type-to-confirm-dialog";
// Marketing (Phase 9 group)
export * from "./marketing";

// Settings
export * from "./settings-ui/settings-row";
export * from "./settings-ui/settings-section";
// Theming
export * from "./theme/mode-toggle";
export * from "./theme/theme-provider";
export * from "./theme/theme-switcher";
