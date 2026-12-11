import Link from "next/link";
import type { ReactNode } from "react";
import { LIVE_PREVIEW_HREF, LIVE_PREVIEW_LABEL } from "@/lib/config/links";
import { Button } from "@/shared/components/ui/button";

/** Long-form article shell for TSX blog posts (tables + FAQ need real markup). */
export function Article({
  title,
  date,
  lede,
  children,
}: {
  title: string;
  date: string;
  lede: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-6 sm:py-20">
      <p className="text-sm text-muted-foreground">
        <Link href="/blog" className="font-semibold text-primary hover:underline">
          Blog
        </Link>{" "}
        · <time dateTime={date}>{date}</time>
      </p>
      <h1 className="mt-3 text-3xl font-extrabold leading-tight tracking-[-0.03em] text-balance sm:text-5xl">
        {title}
      </h1>
      <p className="mt-5 text-lg leading-relaxed text-muted-foreground">{lede}</p>
      <div className="mt-10 flex flex-col gap-10">{children}</div>
      <aside className="fg-headline mt-14 flex flex-col gap-4 rounded-[18px] border bg-card p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-base font-bold leading-snug">
          See real, capped checks in the live showcase.
        </p>
        <Button asChild className="w-fit rounded-full">
          <Link href={LIVE_PREVIEW_HREF}>{LIVE_PREVIEW_LABEL}</Link>
        </Button>
      </aside>
    </main>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-2xl font-extrabold tracking-tight">{title}</h2>
      <div className="flex flex-col gap-4 text-base leading-relaxed text-muted-foreground [&_strong]:text-foreground">
        {children}
      </div>
    </section>
  );
}

export function ShortAnswer({ children }: { children: ReactNode }) {
  return (
    <section className="rounded-[18px] border border-coral/40 bg-coral-soft/50 p-5 sm:p-6">
      <h2 className="text-sm font-extrabold uppercase tracking-wide text-foreground">
        The short answer
      </h2>
      <div className="mt-2 text-base leading-relaxed text-foreground">{children}</div>
    </section>
  );
}

/** Wrapping table: fixed layout, no horizontal scroll, cells break long words. */
export function DataTable({
  caption,
  head,
  rows,
  nowrapCols = [],
}: {
  caption: string;
  head: string[];
  rows: ReactNode[][];
  /** Column indexes that hold short numbers: kept on one line, never split mid-number. */
  nowrapCols?: number[];
}) {
  return (
    <div className="rounded-[18px] border bg-card shadow-sm">
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <caption className="px-4 pt-4 pb-2 text-left text-[13px] font-semibold text-muted-foreground">
          {caption}
        </caption>
        <thead>
          <tr className="border-b bg-muted/50">
            {head.map((h) => (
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
          {rows.map((row, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static article rows
            <tr key={i} className="border-b last:border-b-0">
              {row.map((cell, j) => (
                <td
                  // biome-ignore lint/suspicious/noArrayIndexKey: static article cells
                  key={j}
                  className={`px-3 py-3 align-top leading-relaxed sm:px-4 ${nowrapCols.includes(j) ? "whitespace-nowrap tabular-nums" : "break-words"} ${j === 0 ? "font-semibold text-foreground" : "text-muted-foreground"}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-2xl font-extrabold tracking-tight">FAQ</h2>
      <div className="border-t">
        {items.map((item) => (
          <details key={item.q} className="group border-b py-4">
            <summary className="cursor-pointer list-none text-base font-bold focus-ring [&::-webkit-details-marker]:hidden">
              {item.q}
            </summary>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function faqJsonLd(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({
      "@type": "Question",
      name: i.q,
      acceptedAnswer: { "@type": "Answer", text: i.a },
    })),
  };
}
