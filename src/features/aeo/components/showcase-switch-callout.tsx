import { ArrowRight, Eye } from "lucide-react";
import Link from "next/link";
import type { ShowcaseWorkspace } from "@/features/aeo/lib/showcase-workspace";
import { Button } from "@/shared/components/ui/button";

/**
 * Prominent prompt on a brand-new (still empty) workspace: "see real data now
 * in the live showcase". The workspace is passed in already resolved, so the
 * callout renders nothing for self-hosters who have no showcase.
 *
 * Wording is explicit that the showcase is read-only, so nobody goes looking
 * for a run button there.
 */
export function ShowcaseSwitchCallout({ showcase }: { showcase: ShowcaseWorkspace | null }) {
  if (!showcase) return null;
  return (
    <section
      aria-labelledby="showcase-switch-title"
      data-testid="showcase-switch-callout"
      className="flex flex-col gap-4 rounded-[18px] border-2 border-violet/40 bg-violet-soft p-5 shadow-sm sm:p-6 md:flex-row md:items-center md:justify-between"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-card text-violet">
          <Eye aria-hidden="true" className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="showcase-switch-title" className="text-lg font-extrabold tracking-tight">
            Want to see real data first? Switch to {showcase.name}.
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-foreground/80">
            Your new workspace is empty until you add questions and run your first check.{" "}
            <strong className="font-semibold">{showcase.name}</strong> is a live workspace with real
            results: visibility, competitors, sources and next steps. It is read-only, so you can
            explore every report but not run or change anything there. Your own workspace stays
            exactly as it is.
          </p>
        </div>
      </div>
      <Button asChild className="w-full md:w-auto md:shrink-0">
        <Link href={showcase.href} data-testid="showcase-switch-link">
          Explore {showcase.name} <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </section>
  );
}
