import Link from "next/link";
import { Wordmark } from "@/shared/components/growth/logo";
import { MarketingHeader } from "@/shared/components/growth/marketing-header";

const CREATOR_LINKS = [
  { href: "https://github.com/apsolut", label: "GitHub" },
  { href: "https://www.linkedin.com/in/apsolut", label: "LinkedIn" },
  { href: "https://x.com/apsolut", label: "X" },
  { href: "https://gledach.de", label: "gledach.de" },
] as const;

const FOOTER_COLUMNS = [
  {
    heading: "Product",
    links: [
      { href: "/why-aeo", label: "Why AEO" },
      { href: "/managed", label: "Managed & On-Premise" },
      { href: "/docs", label: "How it works" },
      { href: "/blog", label: "Blog" },
    ],
  },
  {
    heading: "Account",
    links: [
      { href: "/auth/sign-in", label: "Sign in" },
      { href: "/auth/sign-up", label: "Create account" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { href: "/legal/imprint", label: "Imprint" },
      { href: "/legal/privacy", label: "Privacy" },
      { href: "/legal/terms", label: "Terms" },
    ],
  },
] as const;

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <MarketingHeader />
      <div className="flex flex-1 flex-col">{children}</div>
      <footer className="border-t bg-card">
        <div className="mx-auto w-full max-w-[1200px] px-5 py-14 sm:px-8">
          <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
            <div className="flex flex-col gap-3">
              <Wordmark />
              <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
                See how often AI assistants recommend your brand, who they pick instead, and what to
                fix next. Free and open source (MIT). Use your own AI accounts and pay only what the
                engines charge.
              </p>
            </div>
            {FOOTER_COLUMNS.map((column) => (
              <nav key={column.heading} aria-label={column.heading} className="flex flex-col gap-3">
                <p className="text-sm font-bold">{column.heading}</p>
                <ul className="flex flex-col gap-2">
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
          <div className="mt-12 flex flex-col gap-4 border-t pt-6 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1.5">
              <span>© {new Date().getFullYear()} AEO Explorer</span>
              <span>Built for marketing teams who want to be the answer.</span>
            </div>
            <div className="flex flex-col gap-1.5 sm:items-end">
              <span>
                Free MIT open-source project by{" "}
                <span className="font-semibold text-foreground">Aleksandar Perisic</span>
              </span>
              <nav aria-label="Creator links">
                <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  {CREATOR_LINKS.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-8 items-center rounded-sm font-semibold text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-ring"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
