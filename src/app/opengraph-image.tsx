import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt =
  "AEO Explorer: see how AI answers talk about your brand. Free MIT open-source AEO tracker.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Plus Jakarta Sans (SIL OFL 1.1), static instances bundled in the repo so the
// image renders without any network access at build time or in CI.
const fontDir = join(process.cwd(), "src/app/_fonts");

async function loadFonts() {
  try {
    const [semibold, extrabold] = await Promise.all([
      readFile(join(fontDir, "PlusJakartaSans-600.ttf")),
      readFile(join(fontDir, "PlusJakartaSans-800.ttf")),
    ]);
    return [
      { name: "Plus Jakarta Sans", data: semibold, weight: 600 as const, style: "normal" as const },
      {
        name: "Plus Jakarta Sans",
        data: extrabold,
        weight: 800 as const,
        style: "normal" as const,
      },
    ];
  } catch {
    // Fall back to the font bundled with next/og rather than failing the build.
    return undefined;
  }
}

const INK = "#1D1B33";
const MUTED = "#5A5775";
const CORAL = "#F2545B";
const VIOLET = "#5B4FE0";

function LogoMark({ px }: { px: number }) {
  return (
    <svg width={px} height={px} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="2" y="3" width="26" height="22" rx="8" fill={CORAL} />
      <path d="M9 25 L9 30 L15 25 Z" fill={CORAL} />
      <circle cx="23.5" cy="8.5" r="5.5" fill={VIOLET} stroke="#FFFFFF" strokeWidth="2.5" />
      <path
        d="M8.5 17.5 L12.5 13 L15.5 16 L20 10.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default async function OpenGraphImage() {
  const fonts = await loadFonts();
  return new ImageResponse(
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        background: "#F7F7FB",
        color: INK,
        fontFamily: '"Plus Jakarta Sans"',
        overflow: "hidden",
      }}
    >
      {/* Soft coral + violet accent glows */}
      <div
        style={{
          position: "absolute",
          top: -220,
          right: -160,
          width: 620,
          height: 620,
          borderRadius: 9999,
          background:
            "radial-gradient(circle, rgba(242,84,91,0.30) 0%, rgba(242,84,91,0.10) 45%, rgba(242,84,91,0) 70%)",
          display: "flex",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: -260,
          left: -180,
          width: 640,
          height: 640,
          borderRadius: 9999,
          background:
            "radial-gradient(circle, rgba(91,79,224,0.24) 0%, rgba(91,79,224,0.08) 45%, rgba(91,79,224,0) 70%)",
          display: "flex",
        }}
      />

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          padding: "64px 80px 0",
        }}
      >
        {/* Wordmark badge */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            alignSelf: "flex-start",
            gap: 14,
            padding: "10px 24px 10px 14px",
            borderRadius: 9999,
            background: "#FFFFFF",
            border: "1px solid #E4E2F0",
            boxShadow: "0 2px 10px rgba(29,27,51,0.06)",
          }}
        >
          <LogoMark px={40} />
          <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: -0.5 }}>AEO Explorer</div>
        </div>

        <div
          style={{
            display: "flex",
            marginTop: 52,
            maxWidth: 1000,
            fontSize: 76,
            fontWeight: 800,
            lineHeight: 1.06,
            letterSpacing: -2.4,
          }}
        >
          See how AI answers talk about your brand
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            marginTop: 34,
            whiteSpace: "nowrap",
            fontSize: 30,
            fontWeight: 600,
            color: MUTED,
          }}
        >
          <span style={{ whiteSpace: "nowrap" }}>Free MIT open-source AEO tracker</span>
          <span style={{ color: CORAL }}>·</span>
          <span style={{ whiteSpace: "nowrap" }}>Live showcase</span>
          <span style={{ color: VIOLET }}>·</span>
          <span style={{ whiteSpace: "nowrap" }}>Connect via MCP</span>
        </div>
      </div>

      {/* Bottom credit strip */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          height: 84,
          padding: "0 80px",
          borderTop: "1px solid #E4E2F0",
          background: "rgba(255,255,255,0.72)",
          fontSize: 24,
          fontWeight: 600,
          color: MUTED,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              display: "flex",
              width: 12,
              height: 12,
              borderRadius: 9999,
              background: CORAL,
            }}
          />
          <span>by Aleksandar Perisic</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ color: INK }}>aeo-explorer.de</span>
          <span style={{ color: VIOLET }}>·</span>
          <span>MIT Open Source</span>
        </div>
      </div>
    </div>,
    { ...size, fonts },
  );
}
