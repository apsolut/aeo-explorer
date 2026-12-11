import { ImageResponse } from "next/og";

export const alt = "AEO Explorer — track your brand in AI answers";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        alignItems: "center",
        background: "#0a0a0a",
        color: "#fafafa",
        display: "flex",
        flexDirection: "column",
        gap: 24,
        height: "100%",
        justifyContent: "center",
        width: "100%",
      }}
    >
      <div style={{ fontSize: 72, fontWeight: 700 }}>AEO Explorer</div>
      <div style={{ color: "#a3a3a3", fontSize: 32 }}>
        Multi-tenant SaaS kit · tenancy contract · jobs · metered AI
      </div>
    </div>,
    size,
  );
}
