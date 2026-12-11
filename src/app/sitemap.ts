import type { MetadataRoute } from "next";
import "server-only";

import { APP_URL } from "@/lib/config/env";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${APP_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${APP_URL}/why-aeo`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${APP_URL}/managed`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${APP_URL}/blog`, changeFrequency: "weekly", priority: 0.6 },
    {
      url: `${APP_URL}/blog/what-an-ai-visibility-score-can-and-cannot-tell-you`,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${APP_URL}/blog/what-100-aeo-checks-actually-cost`,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    { url: `${APP_URL}/blog/beta-launch`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${APP_URL}/blog/the-40-minute-stack`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${APP_URL}/blog/why-byok`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${APP_URL}/blog/what-is-aeo`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${APP_URL}/legal/imprint`, changeFrequency: "yearly", priority: 0.1 },
    { url: `${APP_URL}/legal/privacy`, changeFrequency: "yearly", priority: 0.1 },
    { url: `${APP_URL}/legal/terms`, changeFrequency: "yearly", priority: 0.1 },
  ];
}
