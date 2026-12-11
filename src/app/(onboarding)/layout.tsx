import Link from "next/link";
import { SignOutLink } from "@/features/onboarding/components/sign-out-link";
import { redirectIfOnboarded } from "@/lib/auth/onboarding-gate";

/**
 * Full-screen onboarding shell (own route-group boundary — NO app shell). Attio
 * pattern: centered card on a quiet background, brand top, footer links. Bounces
 * already-onboarded users straight into the app.
 */
export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  await redirectIfOnboarded();
  return (
    <div className="flex min-h-dvh flex-col items-center justify-between gap-10 bg-muted/30 px-6 py-10">
      <Link href="/app" className="text-sm font-semibold tracking-tight">
        AEO Explorer
      </Link>
      <main className="w-full max-w-md">{children}</main>
      <footer className="flex items-center gap-4 text-xs text-muted-foreground">
        <Link href="/legal/privacy" className="transition-colors hover:text-foreground">
          Privacy
        </Link>
        <Link href="/legal/terms" className="transition-colors hover:text-foreground">
          Support
        </Link>
        <SignOutLink />
      </footer>
    </div>
  );
}
