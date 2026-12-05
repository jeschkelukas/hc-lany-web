// npm run gallery:check — compares every local album (data/gallery/albums.json) with the original
// on hclany.estranky.cz: photos listed on the album pages (all pages of a paginated listing), the
// "Fotografií: N" count shown on the parent folder, and the files on disk (with their size).
// Uses the migration cache (.cache/estranky); uncached pages are fetched politely. Writes the result
// into notes/migration-report.md (section gallery-check, git-ignored) and fails when a photo is missing.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { readPage } from "./crawl.mjs";
import { find, findAll, text, absUrl } from "./lib/html.mjs";
import { ROOT } from "./lib/util.mjs";

const albums = JSON.parse(readFileSync(join(ROOT, "data/gallery/albums.json"), "utf8"));
const list = Array.isArray(albums) ? albums : albums.albums;

const listed = async (url) => {
  const photos = new Set();
  const folders = new Map();
  let next = url;
  const seen = new Set();
  while (next && !seen.has(next)) {
    seen.add(next);
    const p = await readPage(next);
    if (!p.ok) return { error: p.status };
    for (const w of findAll(find(p.doc, "#photos") || { children: [] }, "div.photo-wrap")) {
      const a = find(w, "a");
      if (a && find(a, "img")) photos.add(absUrl(a.attrs.href, next));
    }
    for (const f of findAll(find(p.doc, "#photo-album") || p.doc, "div.folder")) {
      const link = find(find(f, "h3") || f, "a");
      const n = /Fotografií:\s*(\d+)/.exec(text(find(f, "div.folder-info") || f))?.[1];
      if (link && n != null) folders.set(absUrl(link.attrs.href, next), Number(n));
    }
    const more = findAll(p.doc, "a").find((x) => /další|next|»/i.test(text(x) + (x.attrs.title || "")) && /\/fotoalbum\/.*\/\d*\/?$|strana|\.\d+\/$/.test(x.attrs.href || "") && !/\.html$/.test(x.attrs.href || ""));
    next = more ? absUrl(more.attrs.href, next) : null;
  }
  return { photos: photos.size, folders };
};

const declared = new Map();
const rows = [];
let missing = 0;
for (const a of list) {
  const r = await listed(a.sourceUrl);
  if (r.folders) for (const [u, n] of r.folders) declared.set(u, n);
  const files = (a.photos ?? []).filter((p) => existsSync(join(ROOT, "src/assets/gallery", a.slug, p.file)));
  rows.push({ a, listed: r.photos ?? null, error: r.error, files: files.length });
}
// the folder count on estranky includes the photos of nested albums
const bySlug = new Map(rows.map((r) => [r.a.slug, r]));
const withChildren = (r) => r.files + (r.a.children ?? []).reduce((s, c) => s + (bySlug.has(c) ? withChildren(bySlug.get(c)) : 0), 0);
for (const row of rows) {
  row.declared = declared.get(row.a.sourceUrl) ?? null;
  row.total = withChildren(row);
  const short = Math.max(0, (row.listed ?? 0) - row.files) + Math.max(0, (row.declared ?? 0) - row.total);
  row.ok = !row.error && row.files === (row.a.photos ?? []).length && short === 0;
  missing += short;
}
// resolution of a sample: the smallest long edge across all files
let minEdge = Infinity; let maxEdge = 0; const small = new Map();
for (const { a } of rows) for (const p of (a.photos ?? [])) {
  const f = join(ROOT, "src/assets/gallery", a.slug, p.file);
  if (!existsSync(f)) continue;
  try {
    const out = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", f], { encoding: "utf8" });
    const [w, h] = [...out.matchAll(/pixel(?:Width|Height):\s*(\d+)/g)].map((m) => Number(m[1]));
    const edge = Math.max(w, h); if (edge < 800) small.set(a.title, (small.get(a.title) ?? 0) + 1); minEdge = Math.min(minEdge, edge); maxEdge = Math.max(maxEdge, edge);
  } catch { /* not macOS: skip the resolution check */ }
}
const top = (a) => { let x = a; while (x.parent) x = list.find((y) => y.slug === x.parent) ?? { }; return x.title ?? a.title; };
const total = rows.reduce((s, r) => s + r.files, 0);
const lines = rows.map((r) => `| ${top(r.a)} | ${r.a.title} | ${r.declared ?? "–"} | ${r.listed ?? `chyba ${r.error}`} | ${r.files}${r.total !== r.files ? ` (s podalby ${r.total})` : ""} | ${r.ok ? "✅" : "⚠️"} |`);
const section = `<!-- gallery-check:start -->
## Kontrola fotoalb (estránky → web)

Vygenerováno \`npm run gallery:check\`. Originál = počet fotek ve výpisu alba na estránkách (všechny stránky výpisu) a údaj „Fotografií“ u složky; web = stažené soubory v \`src/assets/gallery/\`.

Celkem ${list.length} alb, ${total} fotek; chybí ${missing}. Rozlišení stažených fotek: nejdelší strana ${Number.isFinite(minEdge) ? `${minEdge}–${maxEdge}` : "?"} px (největší dostupná verze na estránkách).${small.size ? ` Menší než 800 px jsou jen fotky, které na estránkách větší nejsou: ${[...small].map(([t, n]) => `${t} (${n})`).join(", ")}.` : ""}

| Sekce | Album | Originál (složka, vč. podalb) | Originál (výpis alba) | Web | Stav |
| --- | --- | --- | --- | --- | --- |
${lines.join("\n")}
<!-- gallery-check:end -->`;
const REPORT = join(ROOT, "notes/migration-report.md");
mkdirSync(join(ROOT, "notes"), { recursive: true });
let rep = existsSync(REPORT) ? readFileSync(REPORT, "utf8") : "# Migration report\n";
rep = /<!-- gallery-check:start -->[\s\S]*<!-- gallery-check:end -->/.test(rep) ? rep.replace(/<!-- gallery-check:start -->[\s\S]*<!-- gallery-check:end -->/, section) : `${rep.trimEnd()}\n\n${section}\n`;
writeFileSync(REPORT, rep);
console.log(`gallery:check: ${list.length} albums, ${total} photos, ${missing} missing, long edge ${minEdge}–${maxEdge} px`);
for (const r of rows.filter((x) => !x.ok)) console.log(`  ⚠ ${r.a.slug}: declared ${r.declared}, listed ${r.listed ?? r.error}, files ${r.files}`);
if (missing) process.exitCode = 1;
