import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import { MERGED_POSTS } from "./lib/blogRedirects";
import { APP_STORE_URL, PLAY_STORE_URL, SITE_URL } from "./lib/constants";
import type { Locale } from "./lib/i18n";

const BLOG_DIR = path.join(process.cwd(), "content/blog");
// Same list as PREFIXED_LOCALES in lib/i18n.ts, which this file cannot import
// at runtime (it pulls JSON in through the "@/" alias).
const PREFIXED_LOCALES: Exclude<Locale, "en">[] = ["ru", "uk", "ro", "de", "es", "it"];
const LOCALES = PREFIXED_LOCALES.join("|");

function slugsIn(dir: string): Set<string> {
  return new Set(fs.readdirSync(dir).filter((f) => f.endsWith(".mdx")).map((f) => f.replace(/\.mdx$/, "")));
}

/**
 * Blog redirects, resolved here so that no URL needs two hops:
 *  - merged posts go to the post that took over their topic, in the same
 *    language when that language has it, else to the English one;
 *  - localized URLs without a translation go to the English post (temporary,
 *    because a translation can still be added).
 */
function blogRedirects() {
  const english = slugsIn(BLOG_DIR);
  const rules: { source: string; destination: string; permanent: boolean }[] = [];
  for (const { from, to, localeTo } of MERGED_POSTS) {
    rules.push({ source: `/blog/:slug(${from.join("|")})`, destination: to, permanent: true });
    for (const locale of PREFIXED_LOCALES) {
      const target = localeTo?.[locale] ?? to;
      const slug = target.match(/^\/blog\/(.+)$/)?.[1];
      const localized = !slug || slugsIn(path.join(BLOG_DIR, locale)).has(slug);
      rules.push({
        source: `/${locale}/blog/:slug(${from.join("|")})`,
        destination: localized ? `/${locale}${target}` : target,
        permanent: true,
      });
    }
  }
  for (const locale of PREFIXED_LOCALES) {
    const translated = slugsIn(path.join(BLOG_DIR, locale));
    const missing = [...english].filter((slug) => !translated.has(slug));
    if (!missing.length) continue;
    rules.push({ source: `/${locale}/blog/:slug(${missing.join("|")})`, destination: "/blog/:slug", permanent: false });
  }
  return rules;
}

// Pages that have a Markdown twin under /agent-md: posts, calculators, FAQ.
const MD_PAGES = [
  "/blog/:slug([^/.]+)",
  "/tools/:slug([^/.]+)",
  "/faq",
  `/:locale(${LOCALES})/blog/:slug([^/.]+)`,
  `/:locale(${LOCALES})/faq`,
];

/**
 * Markdown for AI clients: `<page>.md`, or the page URL itself when the client
 * asks for text/markdown and does not also want HTML at least as much.
 * These are routing rules, so no function runs (this used to be proxy.ts,
 * which ran on every page request).
 */
function markdownRewrites() {
  return MD_PAGES.flatMap((source) => {
    const destination = `/agent-md${source.replace(/\([^)]*\)/g, "")}`;
    return [
      { source: `${source}.md`, destination },
      {
        source,
        has: [{ type: "header" as const, key: "accept", value: ".*text/markdown.*" }],
        missing: [{ type: "header" as const, key: "accept", value: ".*text/html.*" }],
        destination,
      },
      {
        source,
        has: [{ type: "header" as const, key: "accept", value: "text/markdown(?:;\\s*q=1(?:\\.0)?)?\\s*,.*text/html;\\s*q=0.*" }],
        destination,
      },
    ];
  });
}

const nextConfig: NextConfig = {
  experimental: {
    // app/global-not-found.tsx — required with multiple root layouts.
    globalNotFound: true,
  },
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async redirects() {
    // ka/ja/pl were dropped from the site (thin locales). Send their indexed
    // URLs to the English equivalents so link equity isn't lost to 404s.
    return [
      ...blogRedirects(),
      // One download link for all phones. Computers get the page itself.
      // Query parameters (ct, referrer, utm_*) are passed on to the store.
      ...[
        { ua: ".*(iPhone|iPad|iPod).*", destination: APP_STORE_URL },
        { ua: ".*Android.*", destination: PLAY_STORE_URL },
      ].map(({ ua, destination }) => ({
        source: "/get-app",
        has: [{ type: "header" as const, key: "user-agent", value: ua }],
        destination,
        permanent: false,
      })),
      // The Android beta page is gone; the app is on Google Play now.
      { source: "/android", destination: "/", permanent: true },
      { source: "/:locale(ru|uk|ro|de|es|it)/android", destination: "/:locale", permanent: true },
      ...["ka", "ja", "pl"].flatMap((locale) => [
      { source: `/${locale}`, destination: "/", permanent: true },
      { source: `/${locale}/:path*`, destination: "/:path*", permanent: true },
      ]),
    ];
  },
  async rewrites() {
    // OAuth discovery for the MCP connector (Claude, ChatGPT). Clients probe
    // both the bare and the path-suffixed protected-resource URL.
    return {
      // Before the page itself is matched, because the page exists too.
      beforeFiles: markdownRewrites(),
      afterFiles: [
        { source: "/.well-known/oauth-authorization-server", destination: "/api/oauth/metadata/authorization-server" },
        { source: "/.well-known/oauth-authorization-server/:path*", destination: "/api/oauth/metadata/authorization-server" },
        { source: "/.well-known/oauth-protected-resource", destination: "/api/oauth/metadata/protected-resource" },
        { source: "/.well-known/oauth-protected-resource/:path*", destination: "/api/oauth/metadata/protected-resource" },
      ],
      fallback: [],
    };
  },
  async headers() {
    return [
      // Tell clients where the Markdown version of the page is.
      ...MD_PAGES.map((source) => ({
        source,
        headers: [
          {
            key: "Link",
            value: `<${SITE_URL}${source.replace(/\([^)]*\)/g, "")}.md>; rel="alternate"; type="text/markdown"`,
          },
        ],
      })),
      {
        // iOS universal links (group invitations): Apple fetches this
        // extension-less file and requires a JSON content type.
        source: "/.well-known/apple-app-site-association",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
    ];
  },
};

export default nextConfig;
