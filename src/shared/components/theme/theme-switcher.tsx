"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setTheme } from "@/shared/components/theme/actions";
import { THEME_LABELS, THEMES, type ThemeName } from "@/shared/lib/themes";
import { cn } from "@/shared/lib/utils";

/** Settings control for the theme axis (design-system §4). */
export function ThemeSwitcher({ current }: { current: ThemeName }) {
  const router = useRouter();
  const [active, setActive] = useState<ThemeName>(current);
  const [pending, startTransition] = useTransition();

  function choose(theme: ThemeName) {
    setActive(theme);
    document.documentElement.setAttribute("data-theme", theme); // instant, no flash
    startTransition(async () => {
      await setTheme(theme);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-2 sm:grid-cols-3" data-pending={pending || undefined}>
      {THEMES.map((theme) => (
        <button
          key={theme}
          type="button"
          onClick={() => choose(theme)}
          className={cn(
            "rounded-lg border p-3 text-left transition-colors hover:bg-muted/60",
            active === theme && "border-primary ring-2 ring-ring/30",
          )}
        >
          <span className="flex items-center gap-2">
            <ThemeDots theme={theme} />
            <span className="text-sm font-medium">{THEME_LABELS[theme].name}</span>
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {THEME_LABELS[theme].hint}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Tiny preview swatches rendered from the target theme's own tokens. */
function ThemeDots({ theme }: { theme: ThemeName }) {
  return (
    <span data-theme={theme} className="flex items-center gap-1">
      <span className="size-3 rounded-full border border-border bg-background" />
      <span className="size-3 rounded-full bg-primary" />
      <span className="size-3 rounded-full bg-chart-3" />
    </span>
  );
}
