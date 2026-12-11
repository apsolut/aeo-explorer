/**
 * Citation source classification — closed suffix table, no LLM, no HTTP.
 *
 * "Where do the engines get their answers" only means something when the
 * buckets are stable: a new review site we have not listed yet is `other`
 * until someone adds a row here, which keeps the breakdown honest instead of
 * drifting toward whatever a model felt that week.
 *
 * Pure and client-safe (unit-tested directly).
 */

export type SourceChannel = "review" | "blog" | "news" | "forum" | "social" | "docs" | "other";

export const CHANNEL_LABELS: Record<SourceChannel, string> = {
  review: "Review sites",
  blog: "Blogs",
  news: "News",
  forum: "Forums & Q&A",
  social: "Social",
  docs: "Docs & reference",
  other: "Other",
};

/**
 * Order fixed on purpose: a host that could sit in two tables gets a stable
 * winner (first match), so re-ordering this array is a breaking change.
 */
const TABLES: Array<[SourceChannel, string[]]> = [
  [
    "review",
    [
      "g2.com",
      "trustpilot.com",
      "capterra.com",
      "gartner.com",
      "trustradius.com",
      "getapp.com",
      "softwareadvice.com",
      "producthunt.com",
      "slant.co",
    ],
  ],
  [
    "forum",
    [
      "reddit.com",
      "news.ycombinator.com",
      "stackoverflow.com",
      "stackexchange.com",
      "quora.com",
      "discourse.org",
    ],
  ],
  [
    "social",
    [
      "x.com",
      "twitter.com",
      "linkedin.com",
      "youtube.com",
      "facebook.com",
      "instagram.com",
      "tiktok.com",
      "threads.net",
      "bsky.app",
    ],
  ],
  [
    "news",
    [
      "techcrunch.com",
      "reuters.com",
      "bloomberg.com",
      "forbes.com",
      "theverge.com",
      "wired.com",
      "zdnet.com",
      "venturebeat.com",
      "cnet.com",
      "bbc.com",
      "nytimes.com",
      "theinformation.com",
    ],
  ],
  [
    "docs",
    [
      "github.com",
      "npmjs.com",
      "developer.mozilla.org",
      "wikipedia.org",
      "readthedocs.io",
      "docs.rs",
      "pypi.org",
    ],
  ],
  ["blog", ["medium.com", "substack.com", "dev.to", "hashnode.dev", "wordpress.com", "ghost.io"]],
];

/** host suffix match: "sub.g2.com" hits "g2.com", "notg2.com" does not. */
function hostMatches(host: string, suffix: string): boolean {
  return host === suffix || host.endsWith(`.${suffix}`);
}

/** Classify a hostname (lowercase, no scheme) into its channel. */
export function classifySourceHost(host: string): SourceChannel {
  const h = String(host ?? "")
    .toLowerCase()
    .replace(/^www\./, "");
  if (!h) return "other";
  for (const [channel, hosts] of TABLES) {
    for (const s of hosts) {
      if (hostMatches(h, s)) return channel;
    }
  }
  // A blog.* subdomain of an unknown host is still a blog.
  if (h.startsWith("blog.")) return "blog";
  return "other";
}

/**
 * Provider redirect wrappers are infrastructure, not publishers: grouping them
 * as sources makes the proxy the "most cited domain" and buries whoever the
 * engine actually leaned on. Callers should exclude or footnote these.
 */
const REDIRECT_HOSTS = [
  "vertexaisearch.cloud.google.com",
  "grounding-api-redirect.googleapis.com",
  "google.com", // /url?q= redirects
  "bing.com", // /ck/a redirects
];

export function isProviderRedirect(url: string): boolean {
  try {
    const u = new URL(url.startsWith("http") ? url : `https://${url}`);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "vertexaisearch.cloud.google.com") return true;
    if (host === "grounding-api-redirect.googleapis.com") return true;
    if (hostMatches(host, "google.com") && u.pathname === "/url") return true;
    if (hostMatches(host, "bing.com") && u.pathname.startsWith("/ck/")) return true;
    return false;
  } catch {
    return false;
  }
}

// Exported for tests: the redirect host list must stay in sync with the checks.
export const PROVIDER_REDIRECT_HOSTS = REDIRECT_HOSTS;
