import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import { pageSocial } from "@/lib/config/site";
import Link from "next/link";
import { Eyebrow } from "@/shared/components/marketing";

export const metadata: Metadata = {
  title: "Blog",
  description: "Guides and notes on getting your brand recommended by AI assistants.",
  alternates: { canonical: "/blog" },
  ...pageSocial({
    title: "Blog",
    description: "Guides and notes on getting your brand recommended by AI assistants.",
    path: "/blog",
  }),
};

/** Minimal content collection: register posts here (newest first). */
const POSTS = [
  {
    slug: "what-an-ai-visibility-score-can-and-cannot-tell-you",
    title: "What an AI visibility score can and cannot tell you",
    description:
      "A visibility score is a sample, not a ranking. Non-determinism, wording sensitivity and why many citations have no URL.",
    date: "2026-12-11",
  },
  {
    slug: "what-100-aeo-checks-actually-cost",
    title: "What 100 AEO checks actually cost",
    description:
      "The formula, the stated token assumptions and worked examples at the rates in AEO Explorer's model registry.",
    date: "2026-12-11",
  },
  {
    slug: "beta-launch",
    title: "AEO Explorer is in beta — your brand, as AI sees it",
    description:
      "Free and open source (MIT), a live showcase workspace, and an optional managed option. What's live, what beta means, and where this goes.",
    date: "2026-08-12",
  },
  {
    slug: "the-40-minute-stack",
    title: "The 40-minute stack: Cloudflare, Vercel, Turso",
    description:
      "Why Turso is unfair for a starting product, and the itemized 40 minutes from empty domain to a running self-hosted install.",
    date: "2026-08-12",
  },
  {
    slug: "why-byok",
    title: "Why BYOK: the honest economics of AI visibility tools",
    description:
      "A scan costs cents in API calls. Where the rest of a typical subscription goes, and why bringing your own key deletes the markup.",
    date: "2026-08-12",
  },
  {
    slug: "what-is-aeo",
    title: "What is Answer Engine Optimization (AEO)? A practical guide",
    description:
      "There is no page two in an AI answer. Queries, scans, mentions, citations, share of voice — and a starting playbook that works.",
    date: "2026-08-12",
  },
];

export default function BlogIndexPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-16 sm:py-24">
      <header className="flex max-w-xl flex-col gap-4">
        <Eyebrow label="Blog" sublabel="Guides and notes" />
        <h1 className="text-4xl font-extrabold tracking-[-0.03em] sm:text-5xl">Blog</h1>
        <p className="text-base leading-relaxed text-muted-foreground">
          Practical guides on showing up in AI answers, plus notes on how AEO Explorer works.
        </p>
      </header>
      <ul className="mt-14 border-t">
        {POSTS.map((post) => (
          <li key={post.slug} className="border-b">
            <Link href={`/blog/${post.slug}`} className="group flex flex-col gap-2 py-8">
              <p className="font-mono text-xs text-muted-foreground tabular-nums">{post.date}</p>
              <h2 className="text-xl font-semibold tracking-tight">{post.title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{post.description}</p>
              <span className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium">
                Read
                <ArrowRight
                  aria-hidden="true"
                  className="size-3.5 transition-transform group-hover:translate-x-0.5"
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
