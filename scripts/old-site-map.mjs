// npm run oldsite:map — builds data/old-site-map.json: every page and file of the old club website
// (hclany.estranky.cz) that this site replaces, mapped to its new local address. The new site never
// links to the old one (it will be switched off); src/lib/old-site.ts resolves links through this map
// and drops the ones that have no local counterpart. Sources: migrated articles, seasons, meeting
// minutes and photo albums, plus data/manual/old-site-extra.json for pages merged into other pages.
import { readdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = async (p) => readFile(new URL(p, root), "utf8");
const json = async (p) => JSON.parse(await read(p));
export const oldKey = (url) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();
const map = {};
const add = (url, path) => { if (url && /estranky\.cz/i.test(url) && !map[oldKey(url)]) map[oldKey(url)] = path; };

for (const f of (await readdir(new URL("src/content/news/", root))).filter((f) => f.endsWith(".md"))) {
  const source = /^sourceUrl:\s*"?([^"\n]+)"?/m.exec(await read(`src/content/news/${f}`))?.[1];
  add(source, `/aktuality/${f.replace(/\.md$/, "")}/`);
}
const walk = (node, fn) => {
  if (Array.isArray(node)) node.forEach((n) => walk(n, fn));
  else if (node && typeof node === "object") { fn(node); Object.values(node).forEach((n) => walk(n, fn)); }
};
for (const f of (await readdir(new URL("data/seasons/", root))).filter((f) => /^\d{4}-\d{2}\.json$/.test(f))) {
  const season = await json(`data/seasons/${f}`);
  walk(season, (n) => add(n.sourceUrl, `/sezony/${season.id}/`));
}
walk(await json("data/club/minutes.json"), (n) => n.file && add(n.sourceUrl, n.file));
// Parent albums without photos of their own have no page: they lead to the gallery overview.
walk(await json("data/gallery/albums.json"), (n) => n.slug && add(n.sourceUrl, n.photos?.length ? `/galerie/${n.slug}/` : "/galerie/"));
for (const [url, path] of Object.entries(await json("data/manual/old-site-extra.json"))) if (!url.startsWith("_")) map[oldKey(url)] = path;

const sorted = Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(new URL("data/old-site-map.json", root), JSON.stringify(sorted, null, 2) + "\n");
console.log(`old-site-map: ${Object.keys(sorted).length} old addresses → data/old-site-map.json`);
