// @ts-check
import { defineConfig } from "astro/config";

// Static output only: the site is deployable to Cloudflare Pages (or any static host) as-is.
export default defineConfig({
  // Set SITE_URL (e.g. https://hclany.cz) once the domain is known; used for canonical URLs,
  // hreflang alternates, the sitemap and RSS. The default is the planned Cloudflare Pages address.
  site: process.env.SITE_URL || "https://hc-lany.pages.dev",
  output: "static",
  trailingSlash: "always",
  build: { format: "directory" },
  image: { responsiveStyles: false },
  // Czech at /, English under /en/ with English slugs (/en/games/, /en/standings/…). The routes
  // are twins of the Czech pages (scripts/i18n-routes.mjs), the URL mapping is in src/i18n/routes.ts.
  i18n: { locales: ["cs", "en"], defaultLocale: "cs", routing: { prefixDefaultLocale: false, redirectToDefaultLocale: false } },
  prefetch: { prefetchAll: false, defaultStrategy: "hover" },
});
