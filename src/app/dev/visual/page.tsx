import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "server-only";

import { env } from "@/lib/config/env";
import { VisualGallery } from "./gallery";
import { GalleryToolbar } from "./toolbar";

export const metadata: Metadata = {
  title: "Visual gallery",
  robots: { index: false, follow: false },
};

/**
 * /dev/visual (design-system §9.4): the component catalog agents and humans
 * check before building any UI (§8.1). Renders every master-barrel export
 * with deterministic DEMO_* fixtures; the toolbar sweeps all 6 theme x mode
 * combos. Dev/test only — production 404s.
 */
export default function VisualGalleryPage() {
  if (env.NODE_ENV === "production") notFound();

  return (
    <div className="min-h-svh bg-background text-foreground">
      <GalleryToolbar />
      <main className="mx-auto w-full max-w-6xl px-6 py-12">
        <header className="mb-14 space-y-3">
          <p className="font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
            [00] Component gallery / design-system §9.4
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">
            Every shared component, every state
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            All exports of <code className="font-mono text-xs">src/shared/components</code> (Tier
            2), grouped per the §7 inventory and rendered with deterministic demo fixtures. Tier 1
            primitives (button, input, card, …) are exercised throughout the demos and imported
            directly from <code className="font-mono text-xs">shared/components/ui</code>. Check
            here before building UI; gallery completeness is CI-enforced.
          </p>
        </header>
        <VisualGallery />
      </main>
    </div>
  );
}
