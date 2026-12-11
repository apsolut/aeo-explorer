import { ArrowRight, Radio } from "lucide-react";
import Link from "next/link";
import { GITHUB_LABEL, GITHUB_URL } from "@/lib/config/links";
import { getShowcaseLimits } from "@/lib/showcase/limits";
import { Button } from "@/shared/components/ui/button";

/**
 * "Live preview" framing for the public showcase (SHOWCASE_LIMITS_ENABLED=true).
 * Explains that checks and answers are kept short and capped here, and points
 * to the three unlimited paths: bring your own AI (MCP), self-host (GitHub),
 * or Seenlark Managed. Renders nothing on self-hosted installs.
 */
export function LivePreviewBanner({ orgSlug }: { orgSlug: string }) {
  const limits = getShowcaseLimits();
  if (!limits.enabled) return null;

  const caps = [
    limits.dailyChecksLimit !== null ? `${limits.dailyChecksLimit} checks a day` : null,
    limits.maxQuestionsPerOrg !== null ? `up to ${limits.maxQuestionsPerOrg} questions` : null,
  ].filter(Boolean);

  return (
    <section
      aria-labelledby="live-preview-title"
      data-testid="live-preview-banner"
      className="flex flex-col gap-4 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-violet-soft text-violet">
          <Radio aria-hidden="true" className="size-4" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="inline-flex rounded-full bg-coral-soft px-2.5 py-0.5 text-xs font-bold text-foreground">
              Live preview
            </span>
            <span id="live-preview-title" className="text-base font-extrabold tracking-tight">
              You are exploring the live AEO Explorer showcase.
            </span>
          </p>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Checks and answers are real, but kept short and capped here
            {caps.length ? ` (${caps.join(", ")})` : ""}. Connect your own AI through MCP, self-host
            the MIT code for unlimited use, or let Seenlark run it for you.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 lg:shrink-0 lg:justify-end">
        <Button asChild size="sm">
          <Link href={`/app/${orgSlug}/mcp`}>
            Connect your AI <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
            {GITHUB_LABEL}
          </a>
        </Button>
        <Button asChild size="sm" variant="ghost">
          <Link href="/managed">Managed &amp; On-Premise</Link>
        </Button>
      </div>
    </section>
  );
}
