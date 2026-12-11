"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";

export interface SwitcherOrg {
  id: string;
  name: string;
  slug: string;
  mode: string;
}

/** "Vibe Engineering" → "VE"; single-word names take their first two letters. */
function orgInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (!first) return "?";
  const second = words[1];
  if (!second) return first.slice(0, 2).toUpperCase();
  return (first.charAt(0) + second.charAt(0)).toUpperCase();
}

function OrgAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-md bg-primary/10 font-mono font-semibold text-primary ${className ?? ""}`}
    >
      {orgInitials(name)}
    </span>
  );
}

/**
 * Hidden when the user has a single personal org (blueprint Phase 3).
 * The "New organization" entry stays out until flags.newOrganization flips.
 */
export function OrgSwitcher({ orgs, activeSlug }: { orgs: SwitcherOrg[]; activeSlug: string }) {
  const router = useRouter();
  const active = orgs.find((o) => o.slug === activeSlug);

  if (orgs.length <= 1 && active?.mode === "personal") {
    return <span className="text-sm font-medium">{active?.name ?? activeSlug}</span>;
  }

  async function switchTo(org: SwitcherOrg) {
    await authClient.organization.setActive({ organizationId: org.id });
    router.push(`/app/${org.slug}`);
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 px-1.5">
          <OrgAvatar name={active?.name ?? activeSlug} className="size-5 text-xs" />
          <span className="max-w-44 break-words">{active?.name ?? activeSlug}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-xs text-muted-foreground">Workspaces</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {orgs.map((org) => {
          const isActive = org.slug === activeSlug;
          return (
            <DropdownMenuItem key={org.id} onSelect={() => switchTo(org)} className="gap-2.5 py-2">
              <OrgAvatar name={org.name} className="size-7 text-xs" />
              <span className="flex min-w-0 flex-col">
                <span className="break-words text-sm font-medium">{org.name}</span>
                <span className="text-xs text-muted-foreground">
                  {org.mode === "personal" ? "Personal workspace" : "Team workspace"}
                </span>
              </span>
              {isActive ? (
                <Check
                  aria-label="Current workspace"
                  className="ml-auto size-4 shrink-0 text-primary"
                />
              ) : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
