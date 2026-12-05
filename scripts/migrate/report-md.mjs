// Assembles notes/migration-report.md from the per-run fragments in .cache/migrate/.
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ROOT } from "./lib/util.mjs";

// Order of the report sections (prefix match); anything else follows alphabetically.
const ORDER = ["Souhrn", "Sezóny", "Turnaje", "Novinky", "Klub", "Galerie", "Externí", "Opravené překlepy", "Technické"];

export async function writeReport(fragDir) {
  const files = (await readdir(fragDir)).filter((f) => /^report-.*\.json$/.test(f));
  const frags = [];
  for (const f of files) frags.push({ f, ...JSON.parse(await readFile(join(fragDir, f), "utf8")), mtime: (await import("node:fs")).statSync(join(fragDir, f)).mtimeMs });
  frags.sort((a, b) => b.mtime - a.mtime);
  // Drop fragments fully covered by a newer one.
  const keep = [];
  for (const fr of frags) {
    if (keep.some((k) => fr.want.every((w) => k.want.includes(w)))) {
      await rm(join(fragDir, fr.f));
      continue;
    }
    keep.push(fr);
  }
  const sections = new Map();
  const summary = {};
  for (const fr of keep.reverse()) {
    Object.assign(summary, fr.summary);
    for (const [k, lines] of fr.sections) {
      if (!sections.has(k)) sections.set(k, new Set());
      for (const l of lines) sections.get(k).add(l);
    }
  }
  const rank = (k) => {
    const i = ORDER.findIndex((o) => k.startsWith(o));
    return i < 0 ? ORDER.length : i;
  };
  const keys = [...sections.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "cs"));
  const out = [
    "# Migrace starého webu hclany.estranky.cz – report",
    "",
    "Vygenerováno skriptem `node scripts/migrate/run.mjs` (zdroj: https://hclany.estranky.cz/, surové odpovědi v `.cache/estranky/`).",
    "",
    "## Souhrn",
    "",
  ];
  if (summary.seasons) {
    out.push(`- Sezóny (index): ${summary.seasons.index}`);
    for (const f of summary.seasons.files) out.push(`  - ${f}`);
    out.push("  - Legenda: `a(14z,tab,kb,soup,brank,tren)` = soutěž a, 14 zápasů, tabulka, kanadské bodování, soupiska, brankáři, tréninky.");
  }
  if (summary.news) out.push(`- Novinky: ${summary.news.articles} článků, z toho ${summary.news.reports} rozparsovaných reportů ze zápasů, ${summary.news.images} obrázků; ${(summary.news.linkedMatches ?? 0) + (summary.news.autoLinked ?? 0)} zápasů v archivu sezón odkazuje na report (\`reportSourceUrl\`; z toho ${summary.news.autoLinked ?? 0} přiřazeno podle data a výsledku).`);
  if (summary.club) for (const [k, v] of Object.entries(summary.club)) out.push(`- Klub – ${k}: ${v}`);
  if (summary.gallery) for (const [k, v] of Object.entries(summary.gallery)) out.push(`- Galerie – ${k}: ${v}`);
  if (summary.external) for (const [k, v] of Object.entries(summary.external)) out.push(`- Externí – ${k}: ${v}`);
  out.push("");
  for (const k of keys) {
    out.push(`## ${k}`, "");
    for (const l of sections.get(k)) out.push(`- ${l}`);
    out.push("");
  }
  // Keep sections other scripts maintain in the same file (e.g. <!-- archive-tables:start -->…end -->
  // written by scripts/report-archive.mjs).
  const file = join(ROOT, "notes/migration-report.md");
  const prev = await readFile(file, "utf8").catch(() => "");
  const kept = [...prev.matchAll(/<!-- ([\w-]+):start -->[\s\S]*?<!-- \1:end -->/g)].map((m) => m[0]);
  let doc = out.join("\n").trimEnd() + "\n";
  if (kept.length) doc += "\n" + kept.join("\n\n") + "\n";
  await mkdir(join(ROOT, "notes"), { recursive: true });
  await writeFile(file, doc);
}
