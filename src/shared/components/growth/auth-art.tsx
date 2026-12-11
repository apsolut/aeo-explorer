import { ChanceCard, EngineBarsCard, ShareOfVoiceCard } from "./growth-preview";
import { LogoMark } from "./logo";

/**
 * Auth art panel (DESIGN-SYSTEM.md §6.15): coral→violet mesh gradient, soft SVG grain and a
 * floating, slightly tilted mini dashboard with fictional Northwind data. CSS/SVG only.
 * Desktop: right 55-60% of the screen. Mobile: a short top band with the outcome line only.
 */
export function AuthArt() {
  return (
    <div
      aria-hidden="true"
      className="fg-gradient fg-grain relative isolate overflow-hidden lg:min-h-dvh"
    >
      {/* soft light blobs */}
      <div className="pointer-events-none absolute -left-24 top-1/3 size-96 rounded-full bg-white/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-20 -bottom-24 size-[28rem] rounded-full bg-[#5B4FE0]/50 blur-3xl" />

      {/* Mobile band */}
      <div className="relative flex items-center gap-3 px-5 py-6 lg:hidden">
        <span className="shrink-0 rounded-2xl bg-white p-1.5 shadow-sm">
          <LogoMark className="size-7" />
        </span>
        <p className="text-lg font-extrabold leading-snug text-white [text-shadow:0_1px_2px_rgba(29,27,51,.35)]">
          Know who AI recommends. Then become the answer.
        </p>
      </div>

      {/* Desktop composition */}
      <div className="relative hidden h-full min-h-dvh flex-col justify-between p-10 xl:p-14 lg:flex">
        <div className="max-w-md">
          <p className="inline-flex rounded-full bg-[rgba(29,27,51,.38)] px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">
            Demo data · Northwind Analytics
          </p>
          <p className="mt-5 text-[34px] font-extrabold leading-[1.12] tracking-[-0.025em] text-white [text-shadow:0_1px_2px_rgba(29,27,51,.3)]">
            Know who AI recommends. Then become the answer.
          </p>
        </div>

        <div className="relative mx-auto h-[460px] w-full max-w-[560px]">
          <ShareOfVoiceCard
            className="fg-float absolute left-0 top-6 w-[290px]"
            style={{ "--tilt": "-5deg", "--i": 1 } as React.CSSProperties}
          />
          <EngineBarsCard
            className="fg-float absolute right-0 top-0 w-[270px]"
            style={{ "--tilt": "4deg", "--i": 2 } as React.CSSProperties}
          />
          <ChanceCard
            className="fg-float absolute bottom-0 left-16 w-[340px]"
            style={{ "--tilt": "-2deg", "--i": 3 } as React.CSSProperties}
          />
        </div>

        <p className="max-w-md text-sm font-medium text-white/95">
          Northwind went from 25% to 31% share of voice in 30 days. Fictional example.
        </p>
      </div>
    </div>
  );
}
