// npm run links:fix — writes the external link fixes of data/manual/external-links.json into the
// migrated files (news articles, club, gallery and season data), and points links to articles of
// the old club website at the migrated article (/aktuality/<slug>/). Safe to run repeatedly; runs at
// the end of `npm run migrate`. Article texts are otherwise kept verbatim.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { fixUrl, isUnlinked } from "../src/lib/external-links.mjs";

const root = new URL("../", import.meta.url);
const NEWS = new URL("src/content/news/", root);

const newsFiles = (await readdir(NEWS)).filter((f) => f.endsWith(".md"));
const oldKey = (url) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();
const oldSite = new Map();
for (const f of newsFiles) {
  const source = /^sourceUrl:\s*"?([^"\n]+)"?/m.exec(await readFile(new URL(f, NEWS), "utf8"))?.[1];
  if (source) oldSite.set(oldKey(source), `/aktuality/${f.replace(/\.md$/, "")}/`);
}

let changed = 0;
// The old website will be switched off: its links point at the page that replaced it
// (data/old-site-map.json, npm run oldsite:map), or become plain text when there is none.
const oldMap = JSON.parse(await readFile(new URL("data/old-site-map.json", root), "utf8"));
const isOld = (url) => /^https?:\/\/(www\.)?hclany\.estranky\.cz/i.test(url);
const fix = (url) => {
  if (!isOld(url)) return fixUrl(url);
  const key = oldKey(url);
  const album = /\/fotoalbum\/.+\.html$/.test(key) ? oldMap[key.replace(/\/[^/]+\.html$/, "")] : undefined;
  return oldSite.get(key) ?? oldMap[key] ?? album ?? null;
};

// Markdown bodies: [text](url) and <a href="url">; the frontmatter (sourceUrl) is left alone.
const NEWS_EN = new URL("src/content/news-en/", root);
const enFiles = (await readdir(NEWS_EN).catch(() => [])).filter((f) => f.endsWith(".md")).map((f) => new URL(f, NEWS_EN));
for (const file of [...newsFiles.map((f) => new URL(f, NEWS)), ...enFiles]) {
  const text = await readFile(file, "utf8");
  const end = text.indexOf("\n---", 3) + 4;
  const head = text.slice(0, end);
  const body = text.slice(end)
    .replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, (m, label, url) => { const to = isUnlinked(url) ? null : fix(url); return to ? `[${label}](${to})` : label; })
    .replace(/<a\b[^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (m, url, inner) => { const to = fix(url); return to ? m.replace(`href="${url}"`, `href="${to}"`) : inner; })
    .replace(/(^|[\s(])(https?:\/\/(?:www\.)?hclany\.estranky\.cz\/[^\s)<"]*)/g, (m, pre, url) => { const to = fix(url); return to ? `${pre}[${to}](${to})` : pre; });
  if (head + body !== text) { await writeFile(file, head + body); changed += 1; }
}

// JSON data: every string value that is a URL.
const walkJson = (v) => (typeof v === "string" ? (/^https?:\/\//.test(v) ? fixUrl(v) : v) : Array.isArray(v) ? v.map(walkJson) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "sourceUrl" ? x : walkJson(x)])) : v);
for (const dir of ["data/club/", "data/gallery/", "data/seasons/"]) {
  const base = new URL(dir, root);
  for (const f of (await readdir(base).catch(() => [])).filter((x) => x.endsWith(".json"))) {
    const file = new URL(f, base);
    const text = await readFile(file, "utf8");
    const out = `${JSON.stringify(walkJson(JSON.parse(text)), null, 2)}\n`;
    if (out.trim() !== text.trim()) { await writeFile(file, out); changed += 1; }
  }
}
console.log(`links:fix: ${changed} file(s) updated`);

// Dead external links go to notes/migration-report.md (own section, replaced on every run).
const links = JSON.parse(await readFile(new URL("data/manual/external-links.json", root), "utf8"));
const REPORT = new URL("notes/migration-report.md", root);
const report = await readFile(REPORT, "utf8").catch(() => "# Migration report\n");
const rows = Object.entries(links.broken ?? {}).map(([url, b]) => `| ${url} | ${b.status} | ${(b.pages ?? []).map((p) => `\`${p}\``).join(", ")} |`);
const section = `<!-- external-links:start -->
## Externí odkazy (kontrola ${links.checkedAt})

Přesměrované odkazy (${Object.keys(links.replace ?? {}).length}) jsou nahrazené cílovou adresou (\`data/manual/external-links.json\`, \`npm run links:fix\`), odkazy partnerů podle adres ověřených klubem, všude https. Odkazy na články starého webu vedou na převzatý článek. ${(links.unlink ?? []).length} „odkaz“, který byl jen textem výsledku, je zobrazený jako text.

Nefunkční odkazy (ponechané v původním textu, ke zvážení odstranění):

| Odkaz | Stav | Stránky |
| --- | --- | --- |
${rows.join("\n")}
<!-- external-links:end -->`;
const updated = /<!-- external-links:start -->[\s\S]*<!-- external-links:end -->/.test(report)
  ? report.replace(/<!-- external-links:start -->[\s\S]*<!-- external-links:end -->/, section)
  : `${report.trimEnd()}\n\n${section}\n`;
if (updated !== report) {
  await mkdir(new URL(".", REPORT), { recursive: true });
  await writeFile(REPORT, updated);
}
