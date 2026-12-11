import {
  ArrowRight,
  BellRing,
  Check,
  Code,
  Lightbulb,
  ListChecks,
  Quote,
  Radio,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import { pageSocial, SITE_DESCRIPTION, SITE_TITLE } from "@/lib/config/site";
import Link from "next/link";
import { Delta } from "@/shared/components/growth/delta";
import { EngineStrip } from "@/shared/components/growth/engine-strip";
import { InteractiveGrowthPreview } from "@/shared/components/growth/interactive-growth-preview";
import { InteractiveQuestionsPreview } from "@/shared/components/growth/interactive-questions-preview";
import { Reveal } from "@/shared/components/growth/reveal";
import {
  GITHUB_LABEL,
  GITHUB_URL,
  LIVE_PREVIEW_HREF,
  LIVE_PREVIEW_LABEL,
} from "@/lib/config/links";
import { Button } from "@/shared/components/ui/button";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  ...pageSocial({
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    path: "/",
    withSiteSuffix: false,
  }),
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "AEO Explorer",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description:
    "See how often ChatGPT, Perplexity, Gemini, Claude and Grok recommend your brand, which competitors they pick instead, and what to fix next.",
};

const OUTCOMES = [
  {
    icon: Users,
    title: "Know who AI recommends instead of you",
    body: "Every answer is read for brand names. You get one ranked list of you and your competitors, with the change since last period.",
  },
  {
    icon: ListChecks,
    title: "See which buyer questions you can win",
    body: "Each question gets a chance-to-win score, so your team spends time where an answer can actually change.",
  },
  {
    icon: Quote,
    title: "Find the pages AI trusts",
    body: "See which websites the engines quote when they answer. That is where your next article, review or listing should go.",
  },
  {
    icon: BellRing,
    title: "Hear about drops before your boss does",
    body: "When you fall out of an answer, the owners get a note with the exact question and engine, not a dashboard nobody opened.",
  },
];

const STEPS = [
  {
    n: "1",
    title: "Add your brand and rivals",
    body: "Name your company and up to five competitors. Takes two minutes.",
  },
  {
    n: "2",
    title: "Add the questions buyers ask",
    body: "Use our suggestions or paste your own, like “best BI tool for finance teams”.",
  },
  {
    n: "3",
    title: "Get a weekly answer report",
    body: "We ask every engine on a schedule and tell you what changed and what to do next.",
  },
];

export default function LandingPage() {
  return (
    <main className="flex flex-1 flex-col">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON-LD
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="fg-hero-glow pointer-events-none absolute inset-x-0 -top-40 h-[560px] bg-[radial-gradient(50%_60%_at_20%_30%,color-mix(in_oklch,var(--coral)_18%,transparent),transparent_70%),radial-gradient(40%_50%_at_85%_20%,color-mix(in_oklch,var(--violet)_16%,transparent),transparent_70%)]"
        />
        <div className="relative mx-auto grid w-full max-w-[1200px] items-center gap-12 px-5 pt-14 pb-16 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:pt-20 lg:pb-24">
          <div className="flex flex-col items-start gap-6">
            <span className="fg-rise inline-flex items-center gap-2 rounded-full bg-coral-soft px-3 py-1.5 text-xs font-bold text-foreground">
              <span className="relative flex size-2">
                <span
                  aria-hidden="true"
                  className="fg-live-ping absolute inline-flex size-full rounded-full bg-coral"
                />
                <span className="relative inline-flex size-2 rounded-full bg-coral" />
              </span>
              Live showcase · open source (MIT)
            </span>
            <h1
              className="fg-rise text-4xl font-extrabold leading-[1.07] tracking-[-0.035em] text-balance sm:text-5xl lg:text-6xl"
              style={{ "--i": 1 } as React.CSSProperties}
            >
              Get recommended by AI, not just found by search.
            </h1>
            <p
              className="fg-rise max-w-xl text-lg leading-relaxed text-muted-foreground"
              style={{ "--i": 2 } as React.CSSProperties}
            >
              Your buyers now ask ChatGPT, Perplexity and Gemini which tool to pick. AEO Explorer
              shows how often they mention you, which competitor they name instead, and the three
              things to fix this week. This is a live showcase: explore it with real AI visibility
              checks, then self-host the full code for free.
            </p>
            <div
              className="fg-rise flex flex-wrap gap-3"
              style={{ "--i": 3 } as React.CSSProperties}
            >
              <Button
                asChild
                size="lg"
                className="group h-12 rounded-full px-6 text-base transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-10px_color-mix(in_oklch,var(--coral)_70%,transparent)] motion-reduce:hover:translate-y-0"
              >
                <Link href={LIVE_PREVIEW_HREF}>
                  {LIVE_PREVIEW_LABEL}{" "}
                  <ArrowRight
                    aria-hidden="true"
                    className="transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none"
                  />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-12 rounded-full bg-card px-6 text-base"
              >
                <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                  <Code aria-hidden="true" />
                  {GITHUB_LABEL}
                </a>
              </Button>
              <Button
                asChild
                size="lg"
                variant="ghost"
                className="h-12 rounded-full px-5 text-base"
              >
                <Link href="/managed">Managed &amp; On-Premise</Link>
              </Button>
            </div>
            <div
              className="fg-rise flex max-w-xl items-start gap-3 rounded-2xl border bg-card/80 p-4 shadow-sm"
              style={{ "--i": 4 } as React.CSSProperties}
            >
              <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-violet-soft text-violet">
                <Radio aria-hidden="true" className="size-4" />
              </span>
              <p className="text-sm leading-relaxed text-muted-foreground">
                <span className="font-bold text-foreground">How the live showcase works:</span> it
                runs real AI visibility checks, kept short and capped so nobody burns tokens. The
                full MIT code is free to self-host without limits, and Seenlark offers Managed Cloud
                or On-Premise.
              </p>
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
              {[
                "Bring your own API keys (5 AI engines)",
                "Connect Claude, Codex & Cursor via MCP",
                "Free to self-host (MIT)",
              ].map((t) => (
                <li key={t} className="inline-flex items-center gap-1.5">
                  <Check aria-hidden="true" className="size-4 text-good" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <InteractiveGrowthPreview className="fg-rise" />
        </div>
      </section>

      {/* Engines strip */}
      <section className="border-y bg-card">
        <EngineStrip />
      </section>

      {/* Outcomes */}
      <section className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-8 lg:py-24">
        <div className="max-w-2xl">
          <p className="text-sm font-bold text-primary">What you get</p>
          <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.025em] text-balance sm:text-4xl">
            Everything you need to show up in AI answers.
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
            Search gave you ten blue links. AI gives one short list. Either you are on it, or your
            buyer never hears of you.
          </p>
        </div>
        <div className="mt-12 grid gap-5 sm:grid-cols-2">
          {OUTCOMES.map(({ icon: Icon, title, body }, i) => (
            <Reveal
              key={title}
              index={i}
              className="group rounded-[18px] border bg-card p-6 shadow-sm transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-coral/40 hover:shadow-md sm:p-7 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <span className="flex size-11 items-center justify-center rounded-xl bg-coral-soft text-primary transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none">
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <h3 className="mt-5 text-xl font-bold tracking-tight">{title}</h3>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">{body}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Product detail: questions table */}
      <section className="bg-card">
        <div className="mx-auto grid w-full max-w-[1200px] items-center gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:py-24">
          <div>
            <p className="text-sm font-bold text-primary">Buyer questions</p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.025em] text-balance sm:text-4xl">
              Pick the questions you can actually win.
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
              Each question shows what the buyer wants, how often you are mentioned, and your chance
              to win it. Start with the easy wins and work up.
            </p>
            <div className="mt-6 flex items-center gap-3 rounded-2xl bg-background p-4">
              <Lightbulb aria-hidden="true" className="size-5 shrink-0 text-violet" />
              <p className="text-sm">
                Tip: “Comparison” questions move fastest when a trusted review site mentions you.
              </p>
            </div>
          </div>
          <InteractiveQuestionsPreview />
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto w-full max-w-[1200px] px-5 py-20 sm:px-8 lg:py-24">
        <p className="text-sm font-bold text-primary">How it works</p>
        <h2 className="mt-3 max-w-2xl text-3xl font-extrabold tracking-[-0.025em] text-balance sm:text-4xl">
          Set up in ten minutes. Useful by next week.
        </h2>
        <ol className="mt-12 grid gap-5 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <Reveal
              as="li"
              key={s.n}
              index={i}
              className="group rounded-[18px] border bg-card p-6 shadow-sm transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-violet/40 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-violet text-base font-extrabold text-white transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none">
                {s.n}
              </span>
              <h3 className="mt-5 text-lg font-bold">{s.title}</h3>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">{s.body}</p>
            </Reveal>
          ))}
        </ol>
        <div className="mt-10 flex flex-wrap items-center gap-4 rounded-[18px] border bg-card p-6 shadow-sm">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-muted-foreground">
              Example result after 30 days
            </p>
            <p className="mt-1 text-lg font-bold">
              Northwind Analytics went from 25% to 31% share of voice.
            </p>
          </div>
          <Delta value={6} />
        </div>
      </section>

      {/* Managed teaser: the open-source product is free; Seenlark is the turnkey option. */}
      <section className="mx-auto w-full max-w-[1200px] px-5 pb-20 sm:px-8 lg:pb-24">
        <div className="grid items-center gap-8 rounded-[24px] border bg-card p-7 shadow-md fg-headline sm:p-10 md:grid-cols-[1.4fr_1fr]">
          <div className="flex min-w-0 flex-col gap-3">
            <p className="text-sm font-bold text-primary">Live showcase, open source, or managed</p>
            <h2 className="text-2xl font-extrabold tracking-tight text-balance sm:text-3xl">
              Run it yourself, or let Seenlark run it for you.
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              This site is a live showcase with short, capped checks. AEO Explorer itself is MIT
              licensed: self-host it with your own AI accounts, no limits and no license fee. Prefer
              a turnkey setup? Seenlark offers a managed cloud or an on-premise install with
              onboarding and support.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 md:justify-end">
            <Button
              asChild
              size="lg"
              className="group h-12 rounded-full px-6 text-base transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-10px_color-mix(in_oklch,var(--coral)_70%,transparent)] motion-reduce:hover:translate-y-0"
            >
              <Link href={LIVE_PREVIEW_HREF}>
                {LIVE_PREVIEW_LABEL}{" "}
                <ArrowRight
                  aria-hidden="true"
                  className="transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none"
                />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-12 rounded-full bg-card px-6 text-base"
            >
              <Link href="/managed">Managed &amp; On-Premise</Link>
            </Button>
          </div>
        </div>
      </section>
    </main>
  );
}
