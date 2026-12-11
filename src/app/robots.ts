import type { MetadataRoute } from "next";
import "server-only";

import { APP_URL } from "@/lib/config/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/app/", "/admin/", "/api/"] }],
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}
