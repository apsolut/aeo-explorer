import {
  ArrowDown,
  ArrowRight,
  CalendarClock,
  Check,
  Coins,
  FileDown,
  Layers,
  Plug,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { GITHUB_LABEL, GITHUB_URL, LIVE_PREVIEW_HREF } from "@/lib/config/links";
import { pageSocial } from "@/lib/config/site";
import { Reveal } from "@/shared/components/growth/reveal";
import { CTASection } from "@/shared/components/marketing";
import { Button } from "@/shared/components/ui/button";

const TITLE = "Why AEO: turn AI visibility data into real revenue";
const DESCRIPTION =
  "Tracking AI answers is step one. Collect clean data from multiple AI engines affordably with your own API keys or OpenRouter, then pair exports (or live MCP) with GA4, GSC and Semrush/Ahrefs in your monthly review.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/why-aeo" },
  ...pageSocial({ title: TITLE, description: DESCRIPTION, path: "/why-aeo" }),
};

/** Signed-out showcase CTA label, kept in sync with the "Open live showcase" standard. */
const SHOWCASE_LABEL = "Open live showcase";

const CADENCE_TIP =
  "No need to track every day: minimum every 3 days, weekly is best. AI answers fluctuate from run to run, so daily runs spend tokens on noise, while weekly trends give a cleaner signal at a fraction of the cost.";

const STAGES = [
  {
    icon: Coins,
    title: "Collect affordably",
    body: "Use your own direct API keys or one OpenRouter key. You pay provider rates, with zero SaaS token markup.",
  },
  {
    icon: CalendarClock,
    title: "Run the 30-day check",
    body: "Publish 10 pages, then check 30 days later which ones AI engines actually mention or cite.",
  },
  {
    icon: Layers,
    title: "Pair with GA4, GSC & Semrush/Ahrefs",
    body: "Connect AI mentions to clicks, form submissions, keywords, and the seasonal peaks and dips in your niche.",
  },
  {
    icon: Sparkles,
    title: "Drop into your own AI",
    body: "Feed the combined exports (or live MCP) into Claude, Codex, Grok or Perplexity for concrete next-month actions.",
  },
] as const;

const SPEND_POINTS = [
  {
    title: "Model choice",
    body: "Pick which engines and models to check, and switch when a provider changes pricing.",
  },
  {
    title: "Schedule",
    body: "Decide how often each question runs. Weekly is usually enough for a clean trend.",
  },
  {
    title: "Budget",
    body: "Every AI call is billed to your own provider or OpenRouter account, so you can see exactly what it cost.",
  },
] as const;

const PAIRING_ROWS = [
  {
    source: "AEO Explorer",
    tells: "AI mentions, citations and competitor share across the engines you check.",
    unlocks:
      "Which pages and questions AI assistants already trust, and which competitors they name instead.",
  },
  {
    source: "Google Search Console (GSC)",
    tells: "Search impressions, clicks and the ranking queries for each page.",
    unlocks:
      "Whether a page AI mentions also earns search clicks, or ranks for queries nobody asks AI about.",
  },
  {
    source: "Google Analytics 4 (GA4)",
    tells: "Traffic, form submissions and conversions by landing page.",
    unlocks:
      "Whether AI visibility turns into visits and leads, so you can tell real value from vanity mentions.",
  },
  {
    source: "Semrush/Ahrefs",
    tells: "Keyword volume, difficulty, and seasonal highs and lows for your niche.",
    unlocks:
      "Which topics are worth writing next, and when to publish them so they land before peak demand.",
  },
] as const;

const FAQ = [
  {
    q: "Is tracking AI answers enough on its own?",
    a: "No. Tracking tells you whether AI engines mention or cite your pages. The value comes when you pair those results with GA4, Google Search Console and Semrush/Ahrefs in your monthly review, then use your own AI to decide what to write or fix next.",
  },
  {
    q: "Why does AEO Explorer use my own API keys?",
    a: "Because you pay the AI providers directly. With your own direct provider keys, or one OpenRouter key for every model, there is no SaaS markup on top of API calls, and you keep control of model choice, schedule and budget.",
  },
  {
    q: "How often should I run AI visibility checks?",
    a: "No need to track every day: minimum every 3 days, weekly is best. AI answers fluctuate from run to run, so daily runs spend tokens on noise, while weekly trends give a cleaner signal at a fraction of the cost.",
  },
  {
    q: "What does the 30-day, 10-page check tell me?",
    a: "Publish 10 new pages and check 30 days later. If 0 of 10 are mentioned, you are probably tracking the wrong buyer questions or those pages need optimization. If 3 of 10 are mentioned, those 3 have proven AI visibility value, and tracing them back to their keywords and structure shows why they won.",
  },
  {
    q: "Can I connect Claude, Codex, Grok or Perplexity to my data?",
    a: "Yes. Export your results as CSV and drop them into your AI chat together with your GA4, GSC and Semrush/Ahrefs exports. You can also connect Claude, Codex, Cursor or other MCP clients to your workspace through the read-only MCP server.",
  },
] as const;

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[13px] font-extrabold uppercase tracking-wide text-violet">{children}</p>
  );
}

function CadenceTip({ className }: { className?: string }) {
  return (
    <p
      className={`flex items-start gap-2.5 rounded-[14px] border border-violet/25 bg-violet-soft/60 p-4 text-sm leading-relaxed ${className ?? ""}`}
    >
      <CalendarClock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-violet" />
      <span className="min-w-0">
        <strong className="font-bold">Cadence tip:</strong> {CADENCE_TIP}
      </span>
    </p>
  );
}

export default function WhyAeoPage() {
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };

  return (
    <main className="relative flex flex-1 flex-col">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON-LD built from the constants above
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      {/* Hero + short answer */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-40 h-[520px] bg-[radial-gradient(50%_60%_at_20%_30%,color-mix(in_oklch,var(--coral)_16%,transparent),transparent_70%),radial-gradient(40%_50%_at_85%_20%,color-mix(in_oklch,var(--violet)_14%,transparent),transparent_70%)]"
        />
        <div className="relative mx-auto flex w-full max-w-[1200px] flex-col items-center gap-6 px-5 pt-14 pb-12 text-center sm:px-8 sm:pt-20 sm:pb-16">
          <span className="inline-flex items-center gap-2 rounded-full bg-coral-soft px-3 py-1.5 text-[13px] font-bold text-foreground">
            <span className="size-2 rounded-full bg-coral" />
            Why AEO
          </span>
          <h1 className="max-w-3xl text-4xl font-extrabold leading-[1.07] tracking-[-0.035em] text-balance sm:text-5xl lg:text-6xl">
            Turn AI visibility data into real revenue.
          </h1>
          <p className="max-w-2xl text-lg leading-relaxed text-balance text-muted-foreground">
            Tracking AI answers is step one. The payoff comes when you collect that data affordably
            and pair it with the numbers you already review every month.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className="h-12 rounded-full px-6 text-base">
              <Link href={LIVE_PREVIEW_HREF}>
                {SHOWCASE_LABEL} <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-12 rounded-full bg-card px-6 text-base"
            >
              <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                {GITHUB_LABEL}
              </a>
            </Button>
          </div>

          <section
            aria-labelledby="short-answer-title"
            className="mt-4 w-full max-w-3xl rounded-[18px] border border-coral/40 bg-coral-soft/50 p-5 text-left sm:p-7"
          >
            <h2
              id="short-answer-title"
              className="text-[13px] font-extrabold uppercase tracking-wide text-foreground"
            >
              The short answer
            </h2>
            <div className="mt-2 flex flex-col gap-3 text-base leading-relaxed">
              <p>
                Tracking AI answers is step one: collecting clean data from multiple engines,
                affordably, without paying a ~70% SaaS markup on API calls. That is why OpenRouter
                and direct provider APIs are built in from day one.
              </p>
              <p>
                The real payoff is pairing your exports (or live MCP) with GA4, Google Search
                Console and Semrush/Ahrefs in your monthly review, so you can see which pages earn
                AI mentions, which ones bring leads, and what to write next.
              </p>
            </div>
          </section>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-20 px-5 pb-16 sm:gap-24 sm:px-8 sm:pb-20">
        {/* 4-stage workflow */}
        <section aria-labelledby="workflow-title" className="flex flex-col gap-8">
          <Reveal className="mx-auto flex max-w-2xl flex-col items-center gap-3 text-center">
            <Eyebrow>The workflow</Eyebrow>
            <h2
              id="workflow-title"
              className="text-3xl font-extrabold tracking-[-0.025em] text-balance sm:text-4xl"
            >
              From affordable data to next month&apos;s actions
            </h2>
          </Reveal>
          <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {STAGES.map((stage, i) => {
              const Icon = stage.icon;
              const last = i === STAGES.length - 1;
              return (
                <Reveal
                  as="li"
                  key={stage.title}
                  index={i}
                  className="relative flex h-full flex-col gap-3 rounded-[18px] border bg-card p-5 text-card-foreground shadow-sm sm:p-6"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex size-10 items-center justify-center rounded-[12px] bg-violet-soft text-violet">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span className="text-[13px] font-extrabold text-muted-foreground">
                      Step {i + 1}
                    </span>
                  </div>
                  <h3 className="text-lg font-extrabold tracking-tight">{stage.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{stage.body}</p>
                  {last ? null : (
                    <>
                      {/* Desktop: arrow in the gap to the next card. */}
                      <span
                        aria-hidden="true"
                        className="absolute top-1/2 -right-7 hidden size-6 -translate-y-1/2 items-center justify-center text-violet lg:flex"
                      >
                        <ArrowRight className="size-5" />
                      </span>
                      {/* Tablet 2x2 and mobile stack: arrow below the card. */}
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-4 left-1/2 flex size-4 -translate-x-1/2 items-center justify-center text-violet md:hidden"
                      >
                        <ArrowDown className="size-4" />
                      </span>
                    </>
                  )}
                </Reveal>
              );
            })}
          </ol>
        </section>

        {/* Section 1 */}
        <section
          aria-labelledby="spend-title"
          className="grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-start"
        >
          <Reveal className="flex flex-col gap-4">
            <Eyebrow>1 · Control your spend</Eyebrow>
            <h2
              id="spend-title"
              className="text-3xl font-extrabold tracking-[-0.025em] text-balance sm:text-4xl"
            >
              Control your spend, not someone else&apos;s margin
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              Many AI visibility tools buy tokens from the same model providers and resell them
              inside a subscription, often at a large markup. The answers come from the same engines
              either way; the difference pays for the middleman.
            </p>
            <p className="text-base leading-relaxed text-muted-foreground">
              AEO Explorer is bring-your-own-key. Connect direct provider APIs or one OpenRouter key
              for every model, and checks run at the providers&apos; actual rates. The software is
              free and open source (MIT), so there is no token margin to defend.
            </p>
            <Link
              href="/blog/why-byok"
              className="w-fit text-sm font-bold text-violet underline-offset-4 hover:underline"
            >
              Read why BYOK →
            </Link>
          </Reveal>
          <Reveal delay={80} className="flex flex-col gap-4">
            <ul className="flex flex-col gap-3">
              {SPEND_POINTS.map((point) => (
                <li
                  key={point.title}
                  className="flex items-start gap-3 rounded-[16px] border bg-card p-4 shadow-sm sm:p-5"
                >
                  <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-good" />
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-base font-bold">You control {point.title.toLowerCase()}</p>
                    <p className="text-sm leading-relaxed text-muted-foreground">{point.body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <CadenceTip />
          </Reveal>
        </section>

        {/* Section 2 */}
        <section aria-labelledby="loop-title" className="flex flex-col gap-8">
          <Reveal className="flex max-w-3xl flex-col gap-4">
            <Eyebrow>2 · The feedback loop</Eyebrow>
            <h2
              id="loop-title"
              className="text-3xl font-extrabold tracking-[-0.025em] text-balance sm:text-4xl"
            >
              The 30-day, 10-page feedback loop
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              Publishing more pages is easy to measure. Whether AI engines pick them up is not. A
              simple 30-day check turns content output into a clear signal.
            </p>
          </Reveal>
          <div className="grid gap-4 lg:grid-cols-[1fr_auto_1fr_1fr] lg:items-stretch">
            <Reveal className="flex flex-col gap-3 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6">
              <span className="text-[13px] font-extrabold uppercase tracking-wide text-muted-foreground">
                Day 0
              </span>
              <h3 className="text-lg font-extrabold tracking-tight">You publish 10 new pages</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Each page targets a buyer question you track in AEO Explorer.
              </p>
            </Reveal>
            <div
              aria-hidden="true"
              className="flex items-center justify-center text-violet lg:px-1"
            >
              <ArrowDown className="size-5 lg:hidden" />
              <ArrowRight className="hidden size-5 lg:block" />
            </div>
            <Reveal
              index={1}
              className="flex flex-col gap-3 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6"
            >
              <span className="inline-flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-wide text-muted-foreground">
                <X aria-hidden="true" className="size-4" />
                Day 30 · 0 of 10 mentioned
              </span>
              <h3 className="text-lg font-extrabold tracking-tight">Something needs to change</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Either you are tracking the wrong buyer questions, or those pages need optimization.
                Check which questions your buyers actually ask AI, and how the pages are structured.
              </p>
            </Reveal>
            <Reveal
              index={2}
              className="flex flex-col gap-3 rounded-[18px] border border-good/40 bg-good-soft/40 p-5 shadow-sm sm:p-6"
            >
              <span className="inline-flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-wide text-good">
                <Check aria-hidden="true" className="size-4" />
                Day 30 · 3 of 10 mentioned
              </span>
              <h3 className="text-lg font-extrabold tracking-tight">Those 3 have proven value</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                They earned AI visibility. Now trace them back to their keywords and structure to
                see why they won, and repeat what worked on the other 7.
              </p>
            </Reveal>
          </div>
          <Reveal>
            <CadenceTip className="max-w-3xl" />
          </Reveal>
        </section>

        {/* Section 3 */}
        <section aria-labelledby="pair-title" className="flex flex-col gap-8">
          <Reveal className="flex max-w-3xl flex-col gap-4">
            <Eyebrow>3 · Monthly review</Eyebrow>
            <h2
              id="pair-title"
              className="text-3xl font-extrabold tracking-[-0.025em] text-balance sm:text-4xl"
            >
              Pair with GA4, GSC and Semrush/Ahrefs in your monthly review
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              Each source answers a different question. Put them side by side, page by page and
              keyword by keyword, and the picture gets much clearer.
            </p>
          </Reveal>
          <Reveal className="rounded-[18px] border bg-card shadow-sm">
            <table className="w-full table-fixed border-collapse text-left text-sm">
              <caption className="px-4 pt-4 pb-2 text-left text-[13px] font-semibold text-muted-foreground">
                What each data source tells you, and what pairing it unlocks
              </caption>
              <thead>
                <tr className="border-b bg-muted/50">
                  {["Data source", "What it tells you", "What pairing it unlocks"].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="px-3 py-2.5 align-bottom font-bold break-words sm:px-4"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PAIRING_ROWS.map((row) => (
                  <tr key={row.source} className="border-b last:border-b-0">
                    <th scope="row" className="px-3 py-3 align-top font-bold break-words sm:px-4">
                      {row.source}
                    </th>
                    <td className="px-3 py-3 align-top leading-relaxed text-muted-foreground break-words sm:px-4">
                      {row.tells}
                    </td>
                    <td className="px-3 py-3 align-top leading-relaxed text-muted-foreground break-words sm:px-4">
                      {row.unlocks}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Reveal>
          <Reveal className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6">
              <h3 className="text-lg font-extrabold tracking-tight">See seasonal patterns</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Pairing shows when your niche has high and low months for form submissions or
                visitors. A page that earns AI mentions before a seasonal peak is worth far more
                than one that shows up in a quiet month.
              </p>
            </div>
            <div className="flex flex-col gap-2 rounded-[18px] border bg-card p-5 shadow-sm sm:p-6">
              <h3 className="text-lg font-extrabold tracking-tight">
                Know what to write next, instead of guessing
              </h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Pages that win AI mentions, search clicks and leads point to the keywords and
                formats that work for you. Pages that win none of them show where to stop, fix or
                retarget.
              </p>
            </div>
          </Reveal>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Pairing happens in your monthly review: export from each tool and combine the files
            yourself or in your AI. AEO Explorer does not connect to GA4, GSC or Semrush/Ahrefs
            directly.
          </p>
        </section>

        {/* Section 4 */}
        <section
          aria-labelledby="ai-title"
          className="grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-center"
        >
          <Reveal className="flex flex-col gap-4">
            <Eyebrow>4 · Your own AI</Eyebrow>
            <h2
              id="ai-title"
              className="text-3xl font-extrabold tracking-[-0.025em] text-balance sm:text-4xl"
            >
              Export or connect via MCP to Claude, Codex, Grok or Perplexity
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              AEO Explorer&apos;s job is affordable, reliable data collection. The more data you
              pair and drop into Claude, Codex, Grok or Perplexity, the stronger the insights on
              what works and why it works.
            </p>
            <p className="text-base leading-relaxed text-muted-foreground">
              Ask your AI to compare mentioned pages with the ones that were ignored, match them to
              leads and seasonal demand, and propose what to write or update next month.
            </p>
          </Reveal>
          <Reveal delay={80} className="flex flex-col gap-3">
            <div className="flex items-start gap-3 rounded-[16px] border bg-card p-4 shadow-sm sm:p-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-violet-soft text-violet">
                <FileDown aria-hidden="true" className="size-5" />
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-base font-bold">Export CSV</p>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Download mentions, answers, sources and brands as CSV, and upload them next to
                  your GA4, GSC and Semrush/Ahrefs exports.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-[16px] border bg-card p-4 shadow-sm sm:p-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-violet-soft text-violet">
                <Plug aria-hidden="true" className="size-5" />
              </span>
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-base font-bold">Connect live via MCP</p>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Let Claude, Codex, Cursor or other MCP clients read your workspace directly
                  through the read-only MCP server. Running checks still uses your own API keys.
                </p>
              </div>
            </div>
          </Reveal>
        </section>

        {/* FAQ */}
        <section aria-labelledby="faq-title" className="mx-auto w-full max-w-2xl">
          <h2 id="faq-title" className="text-2xl font-extrabold tracking-tight">
            Frequently asked
          </h2>
          <div className="mt-6 border-t">
            {FAQ.map((item) => (
              <details key={item.q} className="group border-b py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-md text-base font-bold focus-ring [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0">{item.q}</span>
                  <Plus
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-45"
                  />
                </summary>
                <p className="mt-3 text-base leading-relaxed text-muted-foreground">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <CTASection
          heading="Collect the data, then find out what works."
          description="Open the live showcase to explore real, capped AI visibility checks, or self-host the full code from GitHub."
          primary={
            <Button asChild size="lg" className="h-12 rounded-full px-6">
              <Link href={LIVE_PREVIEW_HREF}>{SHOWCASE_LABEL}</Link>
            </Button>
          }
          secondary={
            <Button asChild size="lg" variant="outline" className="h-12 rounded-full bg-card px-6">
              <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                {GITHUB_LABEL}
              </a>
            </Button>
          }
          tertiary={
            <Link
              href="/managed"
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              Managed &amp; On-Premise →
            </Link>
          }
        />
      </div>
    </main>
  );
}
