// Entry point of the estranky.cz → Astro migration.
//   node scripts/migrate/run.mjs                 # everything
//   node scripts/migrate/run.mjs seasons news    # selected sections (news needs seasons, runs it too)
// Every HTTP response is cached in .cache/estranky/, so re-runs are offline and deterministic.
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ROOT, report, writeJson, slugify } from "./lib/util.mjs";
import { isOurTeam } from "./lib/names.mjs";
import { stats } from "./lib/fetch.mjs";
import { unknownEntities } from "./lib/html.mjs";
import { migrateSeasons, seasonLinks } from "./seasons.mjs";
import { migrateNews, newsIndex } from "./news.mjs";
import { migrateClub } from "./club.mjs";
import { migrateGallery } from "./gallery.mjs";
import { migrateExternal } from "./external.mjs";
import { writeReport } from "./report-md.mjs";
import { addResearchNotes } from "./notes.mjs";

const ALL = ["seasons", "news", "club", "gallery", "external"];
let want = process.argv.slice(2).filter((a) => ALL.includes(a));
if (!want.length) want = ALL;
if (want.includes("news") && !want.includes("seasons")) want.unshift("seasons");

const summary = {};
const t0 = Date.now();

if (want.includes("seasons")) {
  const r = await migrateSeasons();
  summary.seasons = {
    index: r.index.map((s) => `${s.id}:${s.status}`).join(" "),
    files: r.written.map((w) => `${w.id} [${w.comps.join(" ")}]`),
  };
  console.log(`seasons: ${r.written.length} archived files`);
  addResearchNotes();
}

if (want.includes("news")) {
  const r = await migrateNews(seasonLinks);
  summary.news = r;
  console.log(`news: ${r.articles} articles, ${r.reports} match reports, ${r.images} images`);
  // Keep match → article links only where the article was written; reportSourceUrl === article sourceUrl.
  const dir = join(ROOT, "data/seasons");
  let linked = 0;
  for (const f of await readdir(dir)) {
    if (!/^\d{4}-\d{2}\.json$/.test(f)) continue;
    const season = JSON.parse(await readFile(join(dir, f), "utf8"));
    for (const c of season.competitions)
      for (const m of c.matches) {
        if (!m.reportSourceUrl) continue;
        if (newsIndex.has(m.reportSourceUrl)) linked++;
        else {
          report.add("Sezóny – odkazy na reporty, které neexistují", `${season.id} ${m.date || m.round || ""} ${m.home} – ${m.away}: ${m.reportSourceUrl}`);
          delete m.reportSourceUrl;
        }
      }
    await writeJson(`data/seasons/${f}`, season);
  }
  summary.news.linkedMatches = linked;
  summary.news.autoLinked = await autoLinkReports();
}

if (want.includes("club")) {
  summary.club = await migrateClub();
  console.log("club:", JSON.stringify(summary.club));
}
if (want.includes("gallery")) {
  summary.gallery = await migrateGallery();
  console.log("gallery:", JSON.stringify(summary.gallery));
}
if (want.includes("external")) {
  summary.external = await migrateExternal(await rajceLinksFromContent());
  console.log("external:", JSON.stringify(summary.external));
}

if (unknownEntities.size) report.add("Technické", `Neznámé HTML entity ponechány beze změny: ${[...unknownEntities].join(", ")}`);
for (const f of stats.failed) report.add("Technické – neúspěšné požadavky", `${f.url} → HTTP ${f.status}`);

// Per-section report fragments, so a partial run does not erase the other sections.
const fragDir = join(ROOT, ".cache/migrate");
await mkdir(fragDir, { recursive: true });
await writeFile(join(fragDir, `report-${want.join("+")}.json`), JSON.stringify({ sections: [...report.sections], summary, want }, null, 1));
await writeReport(fragDir);
console.log(`done in ${Math.round((Date.now() - t0) / 1000)} s; network ${stats.network}, cached ${stats.cached}, failed ${stats.failed.length}`);

/** Rajče album links found in the migrated content (articles, season attachments), with a usable title. */
async function rajceLinksFromContent() {
  const out = [];
  const dir = join(ROOT, "src/content/news");
  for (const f of await readdir(dir).catch(() => [])) {
    const t = await readFile(join(dir, f), "utf8");
    const title = /^title: "(.*)"$/m.exec(t)?.[1];
    const date = /^date: "(.*)"$/m.exec(t)?.[1];
    for (const m of t.matchAll(/\]\((https?:\/\/[a-z.-]*rajce\.(?:idnes\.cz|net)\/[^)\s]+)\)/g)) out.push({ url: m[1], title: `Foto: ${JSON.parse(`"${title}"`)}`, date });
  }
  const sdir = join(ROOT, "data/seasons");
  for (const f of await readdir(sdir).catch(() => [])) {
    if (!/^\d{4}-\d{2}\.json$/.test(f)) continue;
    const s = JSON.parse(await readFile(join(sdir, f), "utf8"));
    for (const c of [...s.competitions, ...(s.tournaments || [])])
      for (const a of c.attachments || []) if (a.url && /rajce/.test(a.url)) out.push({ url: a.url, title: `Foto: ${c.title || c.team} ${s.label}`, date: null });
  }
  return out;
}

/**
 * Match reports that the season tables do not link to (e.g. BNB Cup articles listed only in the
 * category): attach them to the archive match with the same opponent and Lány-first score whose
 * date equals the report's match date (or lies within 4 days of the article date). Only unique
 * hits are linked; the article gets the season id in its frontmatter.
 */
async function autoLinkReports() {
  const dir = join(ROOT, "data/seasons");
  const seasons = [];
  for (const f of await readdir(dir)) if (/^\d{4}-\d{2}\.json$/.test(f)) seasons.push({ f, s: JSON.parse(await readFile(join(dir, f), "utf8")) });
  const linkedUrls = new Set();
  const all = [];
  for (const { s } of seasons)
    for (const c of s.competitions)
      for (const m of c.matches) {
        if (m.reportSourceUrl) linkedUrls.add(m.reportSourceUrl);
        all.push({ s, c, m });
      }
  const key = (t) => slugify(t || "").replace(/-?(hc|sk|tj|hk|ho|team)-?/g, "");
  const day = (d) => (d ? Date.parse(d) / 864e5 : NaN);
  const changed = new Set();
  let n = 0;
  for (const [url, a] of newsIndex) {
    if (!a.report || linkedUrls.has(url)) continue;
    const r = a.report;
    const cands = all.filter(({ m }) => {
      if (m.reportSourceUrl || !m.score) return false;
      const ours = isOurTeam(m.home) ? "home" : isOurTeam(m.away) ? "away" : null;
      if (!ours) return false;
      const opp = ours === "home" ? m.away : m.home;
      const sc = ours === "home" ? m.score : [m.score[1], m.score[0]];
      if (sc[0] !== r.score[0] || sc[1] !== r.score[1]) return false;
      const ko = key(opp), kr = key(r.opponent);
      if (!ko || !kr || !(ko.includes(kr) || kr.includes(ko))) return false;
      if (r.matchDate) return m.date === r.matchDate;
      return Math.abs(day(m.date) - day(a.date)) <= 4;
    });
    if (cands.length !== 1) continue;
    const { s, m } = cands[0];
    m.reportSourceUrl = url;
    changed.add(s.id);
    n++;
    report.add("Sezóny – reporty přiřazené podle data a výsledku", `${s.id} ${m.date} ${m.home} – ${m.away} ${m.score.join(":")} ← ${url}`);
    if (!a.season) {
      const file = join(ROOT, "src/content/news", `${a.slug}.md`);
      const t = await readFile(file, "utf8");
      if (!/^season:/m.test(t)) await writeFile(file, t.replace(/\n---\n/, `\nseason: "${s.id}"\n---\n`));
    }
  }
  for (const { f, s } of seasons) if (changed.has(s.id)) await writeJson(`data/seasons/${f}`, s);
  return n;
}
