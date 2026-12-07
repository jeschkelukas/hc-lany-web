// @ts-check
// Sitemap and robots.txt for the built site (dist/). Runs after `astro build` (npm run build).
// Every HTML page except 404 goes into sitemap.xml with its Czech and English versions as
// xhtml:link alternates. The addresses come from the pages themselves (canonical and hreflang
// links written by BaseLayout), so they always use the same SITE_URL as the build.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const DIST = new URL("../dist/", import.meta.url).pathname;

/** @param {string} dir @returns {Promise<string[]>} */
const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((e) => {
  const p = join(dir, e.name);
  return e.isDirectory() ? walk(p) : [p];
}))).flat();

/** @param {string} s */
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** @param {string} tag @param {string} name */
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

const pages = (await walk(DIST)).filter((f) => f.endsWith(".html") && !/(^|\/)404\.html$/.test(f.slice(DIST.length)));
/** @type {{ loc: string, alternates: { lang: string, href: string }[] }[]} */
const entries = [];
for (const file of pages) {
  const head = (await readFile(file, "utf8")).split("</head>")[0] ?? "";
  if (/<meta[^>]+name="robots"[^>]+noindex/.test(head)) continue;
  const links = head.match(/<link\b[^>]*>/g) ?? [];
  const canonical = links.map((l) => (attr(l, "rel") === "canonical" ? attr(l, "href") : undefined)).find(Boolean);
  if (!canonical) continue;
  const alternates = links.flatMap((l) => {
    const lang = attr(l, "hreflang");
    return attr(l, "rel") === "alternate" && lang ? [{ lang, href: attr(l, "href") ?? "" }] : [];
  });
  entries.push({ loc: canonical, alternates });
}
entries.sort((a, b) => a.loc.localeCompare(b.loc));

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
  ...entries.map((e) => [
    "  <url>",
    `    <loc>${esc(e.loc)}</loc>`,
    ...e.alternates.map((a) => `    <xhtml:link rel="alternate" hreflang="${esc(a.lang)}" href="${esc(a.href)}"/>`),
    "  </url>",
  ].join("\n")),
  "</urlset>",
  "",
].join("\n");
await writeFile(join(DIST, "sitemap.xml"), xml);

const origin = entries[0] ? new URL(entries[0].loc).origin : "";
await writeFile(join(DIST, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
console.log(`sitemap: ${entries.length} pages → dist/sitemap.xml, dist/robots.txt`);
