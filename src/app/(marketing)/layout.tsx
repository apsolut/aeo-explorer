import Link from "next/link";
import { Wordmark } from "@/shared/components/growth/logo";
import { MarketingHeader } from "@/shared/components/growth/marketing-header";

const FOOTER_COLUMNS = [
  {
    heading: "Product",
    links: [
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
          <div className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t pt-6 text-xs text-muted-foreground">
            <span>© {new Date().getFullYear()} AEO Explorer</span>
            <span>Built for marketing teams who want to be the answer.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
