"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { isTheme, THEMES, type ThemeName } from "@/shared/lib/themes";
import { cn } from "@/shared/lib/utils";

/**
 * Gallery toolbar (design-system §9.4): sweep all 6 theme x mode combos.
 * The theme axis is set on <html data-theme> LOCALLY (no cookie write — the
 * persisted switcher is the ThemeSwitcher demo below); the mode axis toggles
 * the .dark class through the root next-themes provider.
 */
export function GalleryToolbar() {
  const { resolvedTheme, setTheme: setMode } = useTheme();
  const [theme, setTheme] = useState<ThemeName>("signal");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    // Adopt whatever the cookie-driven layout rendered (zero-flash SSR, §4).
    const current = document.documentElement.getAttribute("data-theme");
    if (isTheme(current)) setTheme(current);
  }, []);

  function applyTheme(next: ThemeName) {
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
  }

  const mode = resolvedTheme === "dark" ? "dark" : "light";

  return (
    <div className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3">
        <p className="font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          /dev/visual
        </p>

        <fieldset className="inline-flex items-center gap-0.5 rounded-lg border bg-muted/40 p-0.5">
          <legend className="sr-only">Theme</legend>
          {THEMES.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={theme === name}
              onClick={() => applyTheme(name)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                theme === name
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {name}
            </button>
          ))}
        </fieldset>

        <Button
          variant="outline"
          size="sm"
          aria-label="Toggle dark mode"
          onClick={() => setMode(mode === "dark" ? "light" : "dark")}
        >
          {mode === "dark" ? (
            <MoonIcon data-icon="inline-start" />
          ) : (
            <SunIcon data-icon="inline-start" />
          )}
          {mounted ? mode : "mode"}
        </Button>

        <p className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">
          {mounted ? `${theme} · ${mode}` : "loading combo…"}
        </p>
      </div>
    </div>
  );
}
