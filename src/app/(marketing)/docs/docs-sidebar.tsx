"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/lib/utils";

const navSections = [
  {
    title: "Getting Started",
    items: [
      { href: "/docs", label: "Overview" },
      { href: "/docs/getting-started", label: "Getting Started" },
      { href: "/docs/setup", label: "Setup" },
      { href: "/docs/configuration", label: "Configuration" },
    ],
  },
  {
    title: "Core Concepts",
    items: [
      { href: "/docs/tenancy", label: "Tenancy & Organizations" },
      { href: "/docs/database", label: "Database" },
    ],
  },
  {
    title: "Features",
    items: [
      { href: "/docs/answers", label: "Answers & Citations" },
      { href: "/docs/ai", label: "AI" },
    ],
  },
  {
    title: "Going Further",
    items: [{ href: "/docs/production", label: "Production & Lifecycle" }],
  },
];

export function DocsSidebar() {
  const pathname = usePathname();

  return (
    <div className="hidden w-60 shrink-0 border-r bg-sidebar/50 lg:block">
      <div className="sticky top-14 h-[calc(100dvh-3.5rem)] overflow-y-auto p-6 text-sm">
        <div className="mb-4 text-xs font-medium uppercase tracking-widest text-muted-foreground">
          Documentation
        </div>

        <nav className="space-y-6">
          {navSections.map((section) => (
            <div key={section.title}>
              <div className="mb-1.5 px-2 text-xs font-medium text-muted-foreground">
                {section.title}
              </div>
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const isActive =
                    item.href === "/docs" ? pathname === "/docs" : pathname.startsWith(item.href);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={cn(
                          "block rounded px-2 py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                          isActive && "bg-muted font-medium text-foreground",
                        )}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </div>
  );
}
