"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { isTheme, THEME_COOKIE } from "@/shared/lib/themes";

/** Persists the theme axis (design-system §4): cookie, 1 year, SSR-read. */
export async function setTheme(theme: string): Promise<{ ok: boolean }> {
  if (!isTheme(theme)) return { ok: false };
  const jar = await cookies();
  jar.set(THEME_COOKIE, theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
  return { ok: true };
}
