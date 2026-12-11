"use client";

import { createContext, useContext } from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

/** Nonce context (populated from x-nonce header via middleware for SEC-12 CSP). */
const NonceContext = createContext<string | undefined>(undefined);

export function useNonce() {
  return useContext(NonceContext);
}

/** Mode axis (light/dark/system) via next-themes class strategy. The theme
 * axis (data-theme) is SSR-only: cookie → <html data-theme>, no client state.
 * Nonce prop passed from server layout for nonce-based style/script CSP. */
export function ThemeProvider({ children, nonce }: { children: React.ReactNode; nonce?: string }) {
  return (
    <NonceContext.Provider value={nonce}>
      <NextThemesProvider attribute="class" defaultTheme="system" enableSystem nonce={nonce}>
        {children}
      </NextThemesProvider>
    </NonceContext.Provider>
  );
}
