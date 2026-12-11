import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { cookies, headers } from "next/headers";
import "server-only";

import { APP_URL } from "@/lib/config/env";
import { ThemeProvider } from "@/shared/components/theme/theme-provider";
import { Toaster } from "@/shared/components/ui/sonner";
import { DEFAULT_THEME, isTheme, THEME_COOKIE } from "@/shared/lib/themes";
import "./globals.css";

// Plus Jakarta Sans and JetBrains Mono are both SIL Open Font License 1.1.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "AEO Explorer",
    template: "%s | AEO Explorer",
  },
  description:
    "See how often ChatGPT, Perplexity, Gemini, Claude and Grok recommend your brand, who they pick instead, and what to fix next.",
  metadataBase: new URL(APP_URL),
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Theme axis from the cookie (SSR — zero flash, design-system §4).
  const cookieTheme = (await cookies()).get(THEME_COOKIE)?.value;
  const theme = isTheme(cookieTheme) ? cookieTheme : DEFAULT_THEME;
  // x-nonce forwarded by proxy for SEC-12 nonce CSP (used for inline <style nonce> in charts etc).
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html
      lang="en"
      data-theme={theme}
      suppressHydrationWarning
      className={`${jakarta.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider nonce={nonce}>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
