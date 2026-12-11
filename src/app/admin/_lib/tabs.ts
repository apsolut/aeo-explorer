import { Cog, LayoutDashboard, Users } from "lucide-react";

export const PLATFORM_TABS = [
  { id: "overview", label: "Overview", href: "/admin", icon: LayoutDashboard },
  { id: "directory", label: "Directory", href: "/admin?tab=directory", icon: Users },
  { id: "jobs", label: "Background jobs", href: "/admin?tab=jobs", icon: Cog },
] as const;

export type PlatformTabId = (typeof PLATFORM_TABS)[number]["id"];

export function parsePlatformTab(value: string | string[] | undefined | null): PlatformTabId {
  const v = Array.isArray(value) ? value[0] : value;
  return PLATFORM_TABS.some((t) => t.id === v) ? (v as PlatformTabId) : "overview";
}
