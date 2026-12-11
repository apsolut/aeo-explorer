import { AuthArt } from "@/shared/components/growth/auth-art";
import { Wordmark } from "@/shared/components/growth/logo";

/**
 * Split-screen auth (DESIGN-SYSTEM.md §7.6): form on the left (about 44%), art on the right.
 * Below 1024px the art collapses to a short top band and the form takes the full width.
 * The card chrome of the existing forms is flattened here so each form reads as a page.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-card lg:grid lg:grid-cols-[minmax(0,44fr)_minmax(0,56fr)]">
      <div className="order-2 flex flex-1 flex-col px-5 pb-10 sm:px-10 lg:order-1 lg:min-h-dvh lg:px-14 xl:px-20">
        <div className="hidden h-20 items-center lg:flex">
          <Wordmark />
        </div>
        <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-start py-4 lg:justify-center lg:py-6 [&_[data-slot=card]]:gap-6 [&_[data-slot=card]]:overflow-visible [&_[data-slot=card]]:border-0 [&_[data-slot=card]]:bg-transparent [&_[data-slot=card]]:py-0 [&_[data-slot=card]]:shadow-none [&_[data-slot=card]]:[--card-spacing:0px] [&_[data-slot=card-description]]:text-base [&_[data-slot=card-footer]]:border-0 [&_[data-slot=card-footer]]:bg-transparent [&_[data-slot=card-title]]:text-[32px] [&_[data-slot=card-title]]:leading-[1.15] [&_[data-slot=card-title]]:font-extrabold [&_[data-slot=card-title]]:tracking-[-0.025em] [&_input]:h-11 [&_input]:rounded-xl [&_input]:text-base [&_button[type=submit]]:min-h-11">
          {children}
        </main>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Live showcase of the open-source AEO Explorer. Checks are kept short and capped here; the
          full MIT code is free to self-host.
        </p>
      </div>
      <div className="order-1 lg:order-2">
        <AuthArt />
      </div>
    </div>
  );
}
