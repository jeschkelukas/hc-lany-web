// @ts-check
import { defineConfig } from "astro/config";

// Static output only: the site is deployable to Cloudflare Pages (or any static host) as-is.
export default defineConfig({
  // Set SITE_URL (e.g. https://hclany.cz) once the domain is known; used for canonical URLs.
  site: process.env.SITE_URL || undefined,
  output: "static",
  trailingSlash: "always",
  build: { format: "directory" },
  image: { responsiveStyles: false },
  prefetch: { prefetchAll: false, defaultStrategy: "hover" },
});
