import { ArrowRight, Check, Plus } from "lucide-react";
import type { Metadata } from "next";
import { pageSocial } from "@/lib/config/site";
import Link from "next/link";
import { CTASection } from "@/shared/components/marketing";
import { Badge } from "@/shared/components/ui/badge";
import {
  GITHUB_LABEL,
  GITHUB_URL,
  LIVE_PREVIEW_HREF,
  LIVE_PREVIEW_LABEL,
} from "@/lib/config/links";
import { Button } from "@/shared/components/ui/button";

export const metadata: Metadata = {
  title: "Managed & On-Premise",
  description:
    "AEO Explorer is free and open source (MIT). If you would rather not run it yourself, Seenlark offers a managed cloud or an on-premise install.",
  alternates: { canonical: "/managed" },
  ...pageSocial({
    title: "Managed & On-Premise",
    description:
      "AEO Explorer is free and open source (MIT). If you would rather not run it yourself, Seenlark offers a managed cloud or an on-premise install.",
    path: "/managed",
  }),
};

/** Canonical Seenlark address (the domain used across Alek's Seenlark workspace). */
const SEENLARK_URL = "https://seenlark.com";

const FAQ = [
  {
    q: "Is AEO Explorer really free under MIT?",
    a: "Yes. The full source code is on GitHub under the MIT license: you can run it, change it and use it commercially, with no license fee and no feature locked behind a plan. You bring your own AI accounts, so the only cost is what the AI engines charge you plus your own hosting.",
  },
  {
    q: "When should we choose Seenlark?",
    a: "Choose Seenlark when you want the result without running the software: no servers to look after, no upgrades to apply and no API keys to manage, plus onboarding and support from people who do this every day. If your team is comfortable hosting a Next.js app and managing its own keys, AEO Explorer on its own is likely enough.",
  },
  {
    q: "Can Seenlark run on-premise?",
    a: "Yes. Seenlark can be installed inside your own environment, with enterprise support and dedicated onboarding, for teams that cannot send data to a shared cloud. Get in touch through seenlark.com to talk through your setup.",
  },
] as const;

const OSS_POINTS = [
  "Self-host on your own infrastructure",
  "Use your own AI API keys, no markup on AI costs",
  "Unlimited checks, questions and competitors",
  "Full source code, change anything you need",
  "Zero license fees, MIT licensed",
] as const;

const MANAGED_POINTS = [
  "Managed cloud, or installed on-premise in your own environment",
  "No servers, upgrades or API keys for your team to manage",
  "Dedicated onboarding for your marketing team",
  "Enterprise support",
  "On-premise deployment for strict data rules",
] as const;

function PointList({ points }: { points: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-3 border-t pt-5">
      {points.map((point) => (
        <li key={point} className="flex items-start gap-2.5 text-sm leading-relaxed">
          <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-good" />
          <span className="min-w-0">{point}</span>
        </li>
      ))}
    </ul>
  );
}

export default function ManagedPage() {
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
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-20 px-5 py-16 sm:gap-24 sm:px-8 sm:py-20">
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON-LD built from the constants above
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      <header className="mx-auto flex max-w-2xl flex-col items-center gap-4 text-center">
        <span className="inline-flex items-center gap-2 rounded-full bg-coral-soft px-3 py-1.5 text-xs font-bold">
          <span className="size-2 rounded-full bg-coral" />
          Managed &amp; On-Premise
        </span>
        <h1 className="text-4xl font-extrabold tracking-[-0.035em] text-balance sm:text-6xl">
          Run it yourself for free, or let Seenlark run it for you.
        </h1>
        <p className="text-lg leading-relaxed text-balance text-muted-foreground">
          AEO Explorer is free and open source. This site is its live showcase, with short, capped
          checks so you can see how it works. Teams that want a turnkey setup can use Seenlark as a
          managed cloud, or have it installed in their own environment.
        </p>
      </header>

      <div className="mx-auto grid w-full max-w-5xl gap-5 md:grid-cols-2">
        <section
          aria-labelledby="oss-title"
          className="flex flex-col gap-6 rounded-[18px] border bg-card p-6 text-card-foreground shadow-sm sm:p-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 id="oss-title" className="text-xl font-extrabold tracking-tight">
                AEO Explorer
              </h2>
              <p className="text-sm font-semibold text-muted-foreground">
                Free &amp; Open Source (MIT)
              </p>
            </div>
            <Badge className="rounded-full bg-violet-soft px-2.5 py-1 text-xs font-bold text-violet">
              Self-hosted
            </Badge>
          </div>
          <p className="text-base leading-relaxed text-muted-foreground">
            Host it on your own infrastructure with your own AI API keys. Unlimited checks, the full
            source code and zero license fees.
          </p>
          <PointList points={OSS_POINTS} />
          <div className="mt-auto flex flex-wrap gap-3">
            <Button asChild size="lg" className="rounded-full">
              <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                {GITHUB_LABEL} <ArrowRight aria-hidden="true" />
              </a>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-full">
              <Link href={LIVE_PREVIEW_HREF}>{LIVE_PREVIEW_LABEL}</Link>
            </Button>
          </div>
        </section>

        <section
          aria-labelledby="managed-title"
          className="flex flex-col gap-6 rounded-[18px] border border-coral bg-card p-6 text-card-foreground shadow-lg ring-2 ring-coral/30 sm:p-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 id="managed-title" className="text-xl font-extrabold tracking-tight">
                Seenlark
              </h2>
              <p className="text-sm font-semibold text-muted-foreground">
                Managed Cloud or On-Premise
              </p>
            </div>
            <Badge className="rounded-full bg-coral-soft px-2.5 py-1 text-xs font-bold text-foreground">
              Turnkey
            </Badge>
          </div>
          <p className="text-base leading-relaxed text-muted-foreground">
            A ready-to-use platform for teams that do not want to manage servers, upgrades or API
            keys. Use it as a managed cloud, or have it installed on-premise in your own
            environment, with enterprise support and dedicated onboarding.
          </p>
          <PointList points={MANAGED_POINTS} />
          <div className="mt-auto flex flex-wrap gap-3">
            <Button asChild size="lg" className="rounded-full">
              <a href={SEENLARK_URL} target="_blank" rel="noopener noreferrer">
                Visit Seenlark <ArrowRight aria-hidden="true" />
              </a>
            </Button>
          </div>
        </section>
      </div>

      <section className="mx-auto w-full max-w-2xl">
        <h2 className="text-2xl font-extrabold tracking-tight">Frequently asked</h2>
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
        heading="See it working before you decide."
        description="Open the live showcase to explore real, capped AI visibility checks, or self-host the full code from GitHub."
        primary={
          <Button asChild size="lg" className="h-12 rounded-full px-6">
            <Link href={LIVE_PREVIEW_HREF}>{LIVE_PREVIEW_LABEL}</Link>
          </Button>
        }
        tertiary={
          <Link href="/docs" className="underline-offset-4 hover:text-foreground hover:underline">
            Read how it works →
          </Link>
        }
      />
    </main>
  );
}
