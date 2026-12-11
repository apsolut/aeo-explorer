import type { Metadata } from "next";

/** Canonical public origin, used when NEXT_PUBLIC_APP_URL is not set. */
export const SITE_FALLBACK_URL = "https://aeo-explorer.de";
export const SITE_NAME = "AEO Explorer";
export const SITE_TITLE = "AEO Explorer: see how AI answers talk about your brand";
export const SITE_DESCRIPTION =
  "Free MIT open-source AI visibility tracker and live showcase. See how ChatGPT, Perplexity, Claude, Gemini and Grok talk about your brand, who they recommend instead, and what to fix next.";

export const AUTHOR = {
  name: "Aleksandar Perisic",
  url: "https://github.com/apsolut",
  twitter: "@apsolut",
} as const;

/**
 * Origin for absolute metadata URLs (og:image, canonical). Reads
 * NEXT_PUBLIC_APP_URL directly so an unset value falls back to the public
 * domain rather than the localhost default used by runtime config.
 */
export function siteMetadataBase(): URL {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/^["\\]+|["\\]+$/g, "");
  if (raw) {
    try {
      return new URL(raw);
    } catch {
      // fall through to the public domain
    }
  }
  return new URL(SITE_FALLBACK_URL);
}

type PageSocial = {
  title: string;
  description: string;
  path: string;
  /** Full <title> when the page title template applies ("%s · AEO Explorer"). */
  withSiteSuffix?: boolean;
};

const OG_ALT =
  "AEO Explorer: see how AI answers talk about your brand. Free MIT open-source AEO tracker.";

/**
 * Explicit image references. Next only attaches the file-based
 * `opengraph-image`/`twitter-image` to segments that do not define their own
 * `openGraph`/`twitter` objects, so pages that override them must point at the
 * generated images themselves.
 */
export const OG_IMAGES = [{ url: "/opengraph-image", width: 1200, height: 630, alt: OG_ALT }];
export const TWITTER_IMAGES = [{ url: "/twitter-image", width: 1200, height: 630, alt: OG_ALT }];

/**
 * Per-page OpenGraph + Twitter metadata. Next replaces (does not merge) a
 * parent's `openGraph`/`twitter` objects, so shared fields are repeated here.
 * Images come from the root `opengraph-image.tsx` / `twitter-image.tsx`.
 */
export function pageSocial({
  title,
  description,
  path,
  withSiteSuffix = true,
}: PageSocial): Pick<Metadata, "openGraph" | "twitter"> {
  const socialTitle = withSiteSuffix ? `${title} · ${SITE_NAME}` : title;
  return {
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: "en_US",
      url: path,
      title: socialTitle,
      description,
      images: OG_IMAGES,
    },
    twitter: {
      card: "summary_large_image",
      creator: AUTHOR.twitter,
      title: socialTitle,
      description,
      images: TWITTER_IMAGES,
    },
  };
}

/** Article metadata for blog posts written by the author. */
export function articleSocial({
  title,
  description,
  path,
  publishedTime,
}: {
  title: string;
  description: string;
  path: string;
  publishedTime: string;
}): Pick<Metadata, "authors" | "openGraph" | "twitter"> {
  const socialTitle = `${title} · ${SITE_NAME}`;
  return {
    authors: [{ name: AUTHOR.name, url: AUTHOR.url }],
    openGraph: {
      type: "article",
      siteName: SITE_NAME,
      locale: "en_US",
      url: path,
      title: socialTitle,
      description,
      publishedTime,
      authors: [AUTHOR.name],
      images: OG_IMAGES,
    },
    twitter: {
      card: "summary_large_image",
      creator: AUTHOR.twitter,
      title: socialTitle,
      description,
      images: TWITTER_IMAGES,
    },
  };
}

/** BlogPosting JSON-LD with author attribution. */
export function blogPostingJsonLd({
  title,
  description,
  path,
  datePublished,
}: {
  title: string;
  description: string;
  path: string;
  datePublished: string;
}) {
  const base = siteMetadataBase().toString().replace(/\/$/, "");
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: title,
    description,
    datePublished,
    url: `${base}${path}`,
    mainEntityOfPage: `${base}${path}`,
    author: { "@type": "Person", name: AUTHOR.name, url: AUTHOR.url },
    publisher: { "@type": "Person", name: AUTHOR.name, url: AUTHOR.url },
  };
}
