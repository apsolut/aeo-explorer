import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import packageJson from "../../../../package.json";
import { UserMenu } from "@/shared/components/app-shell/user-menu";
import { Wordmark } from "@/shared/components/growth/logo";
import { ModeToggle } from "@/shared/components/theme/mode-toggle";
import { Badge } from "@/shared/components/ui/badge";
import { PlatformMobileDrawer, PlatformSidebarNav } from "./platform-nav";

/**
 * Persistent Platform shell: same frame as the workspace shell
 * (src/app/app/[orgSlug]/layout.tsx) — 64px sidebar column with the 72px logo
 * row, sticky blurred top bar, 1280px content column — so /admin feels native
 * instead of a separate unstyled island.
 */
export function PlatformShell({
  name,
  email,
  children,
}: {
  name: string;
  email: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh w-full bg-background">
      <aside className="hidden w-64 shrink-0 border-r bg-sidebar md:block">
        <div className="sticky top-0 flex h-dvh flex-col overflow-y-auto">
          <div className="flex h-[72px] shrink-0 items-center border-b border-sidebar-border/60 px-5 pt-1">
            <Wordmark href="/admin" />
          </div>
          <Suspense fallback={null}>
            <PlatformSidebarNav />
          </Suspense>
          <div className="mt-auto shrink-0 px-5 py-4 text-xs text-muted-foreground">
            Version {packageJson.version} · made by{" "}
            <a
              href="https://github.com/apsolut"
              target="_blank"
              rel="noreferrer"
              className="underline-offset-2 hover:text-foreground hover:underline"
            >
              apsolut
            </a>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background/90 px-3 py-2 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Suspense fallback={null}>
              <PlatformMobileDrawer />
            </Suspense>
            <Badge className="bg-violet-soft text-violet">Platform admin</Badge>
          </div>
          <div className="flex items-center gap-1">
            <Link
              href="/app"
              className="hidden min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-ring sm:inline-flex"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to workspace
            </Link>
            <ModeToggle />
            <UserMenu name={name} email={email} />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
