import Link from "next/link";
import { cn } from "@/shared/lib/utils";

/** Original AEO Explorer mark: a coral answer bubble with a violet signal dot. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7 shrink-0", className)} aria-hidden="true">
      <rect x="2" y="3" width="26" height="22" rx="8" fill="var(--coral)" />
      <path d="M9 25 L9 30 L15 25 Z" fill="var(--coral)" />
      <circle
        cx="23.5"
        cy="8.5"
        r="5.5"
        fill="var(--violet)"
        stroke="var(--card)"
        strokeWidth="2.5"
      />
      <path
        d="M8.5 17.5 L12.5 13 L15.5 16 L20 10.5"
        fill="none"
        stroke="#fff"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Wordmark({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn("inline-flex items-center gap-2 rounded-md focus-ring", className)}
    >
      <LogoMark />
      <span className="text-base font-extrabold tracking-tight">AEO Explorer</span>
    </Link>
  );
}
