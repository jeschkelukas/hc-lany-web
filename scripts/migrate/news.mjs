// News & articles: every article in the estranky categories (all pages), the homepage and
// the stand-alone articles linked from the season archive → src/content/news/<slug>.md.
import { readPage, parseListing, canon, linksIn, isFile } from "./crawl.mjs";
import { find, findAll, text } from "./lib/html.mjs";
import { toMarkdown } from "./lib/markdown.mjs";
import { parseReport } from "./lib/report.mjs";
import { saveImage, saveFile, bestImageUrl } from "./lib/images.mjs";
import { SITE, ROOT, writeText, report, slugFromUrl, slugify, parseCzDate, yq, isPrivateFile } from "./lib/util.mjs";
import { rm, readdir } from "node:fs/promises";
import { join } from "node:path";

// estranky category → NewsFrontmatter.category (+ team for the old A/B/youth categories).
const CATEGORIES = {
  "hc-lany": { category: "hc-lany", team: null },
  "bnb-cup": { category: "bnb-cup", team: null },
  "hc-lany-a": { category: "hc-lany", team: "HC Lány A" },
  "hc-lany-b": { category: "hc-lany", team: "HC Lány B" },
  dorostenci: { category: "hc-lany", team: "HC Lány dorost" },
};
// Menu pages that only wrap a GameStats iframe (replaced by the new site's GameStats pages).
const IFRAME_PAGES = ["rozpis-utkani-2026-2027", "tabulka-souteze-2026-2027", "kanadske-bodovani-2026-2027"];

export const newsIndex = new Map(); // sourceUrl → { slug, date, title, report }

async function listCategory(cat) {
  const items = [];
  const seen = new Set();
  for (let pageNo = 1; pageNo <= 40; pageNo++) {
    const url = pageNo === 1 ? `${SITE}/clanky/${cat}/` : `${SITE}/clanky/${cat}.${pageNo}/`;
    const page = await readPage(url);
    if (!page.ok) break;
    const found = parseListing(page).filter((a) => !seen.has(a.url));
    if (!found.length) break;
    for (const a of found) {
      seen.add(a.url);
      items.push({ ...a, cat, listingUrl: url });
    }
  }
  return items;
}

/**
 * seasonLinks: { reportUrls: Map(url → {seasonId, match, team}), extraArticles: Map(url → {seasonId, label, team}) }
 */
export async function migrateNews(seasonLinks) {
  const all = new Map();
  const skippedData = [];
  for (const cat of Object.keys(CATEGORIES)) {
    const items = await listCategory(cat);
    report.add("Novinky – kategorie", `/clanky/${cat}/: ${items.length} článků`);
    for (const it of items) if (!all.has(it.url)) all.set(it.url, it);
  }
  // Homepage (newest articles of all categories).
  const home = await readPage(`${SITE}/`);
  if (home.ok) for (const it of parseListing(home)) if (!all.has(it.url)) all.set(it.url, { ...it, cat: catFromUrl(it.url) });
  // Stand-alone articles linked from the season archive (match reports, off-season activities).
  for (const [url, info] of seasonLinks.reportUrls) if (!all.has(url)) all.set(url, { url, title: null, date: null, cat: catFromUrl(url), season: info });
  for (const [url, info] of seasonLinks.extraArticles) if (!all.has(url)) all.set(url, { url, title: null, date: null, cat: catFromUrl(url), season: info, extra: true });
  for (const [url, it] of all) {
    const s = seasonLinks.reportUrls.get(url) || seasonLinks.extraArticles.get(url);
    if (s && !it.season) it.season = s;
    // Season data pages (schedules, tables, rosters filed in the A/B/youth categories) live in data/seasons.
    if (seasonLinks.dataPages.has(url) && !seasonLinks.reportUrls.has(url) && !seasonLinks.extraArticles.has(url)) {
      all.delete(url);
      skippedData.push(url);
    }
  }
  report.add("Novinky – kategorie", `${skippedData.length} článků v rubrikách jsou ve skutečnosti stránky archivu sezón (rozpisy, tabulky, bodování) – převedeny do data/seasons, ne do novinek.`);

  // Clean previous output of this generator (only files that carry our marker).
  const outDir = join(ROOT, "src/content/news");
  for (const f of await readdir(outDir).catch(() => [])) if (f.endsWith(".md")) await rm(join(outDir, f));

  const slugs = new Map();
  let reports = 0;
  let images = 0;
  const failedImages = [];
  for (const it of [...all.values()].sort((a, b) => (a.date || "").localeCompare(b.date || ""))) {
    const page = await readPage(it.url);
    if (!page.ok) {
      report.add("Novinky – nedostupné články", `${it.title || it.url} → HTTP ${page.status} (${it.url})`);
      continue;
    }
    if (!page.area) {
      report.add("Novinky – prázdné články", `${page.title || it.title} – bez obsahu (${it.url})`);
      continue;
    }
    let slug = slugFromUrl(it.url);
    if (slugs.has(slug)) slug = `${slugify(it.cat || "clanek")}-${slug}`;
    for (let k = 2; slugs.has(slug); k++) slug = `${slugFromUrl(it.url)}-${k}`;
    slugs.set(slug, it.url);
    const title = cleanTitle(page.title || it.title || slug);

    // Date: listing date → match date from the season schedule → date in title/URL.
    let date = it.date;
    let dateSource = "listing";
    if (!date && it.season?.match?.date) {
      date = it.season.match.date;
      dateSource = "match";
    }
    if (!date) {
      const d = /(\d{1,2})[._](\d{1,2})[._](20\d\d)/.exec(it.url) || /(\d{1,2})\.\s*(\d{1,2})\.\s*(20\d\d)/.exec(title);
      if (d) {
        date = parseCzDate(`${d[1]}.${d[2]}.${d[3]}`);
        dateSource = "title";
      }
    }
    if (!date) {
      const body = text(page.area);
      const d = /(\d{1,2})\.\s*(\d{1,2})\.\s*(20\d\d)/.exec(body);
      if (d) {
        date = parseCzDate(`${d[1]}.${d[2]}.${d[3]}`);
        dateSource = "text";
      }
    }
    if (!date && it.season?.seasonId) {
      // Last resort: the season's first day; flagged as approximate.
      date = `${it.season.seasonId.slice(0, 4)}-09-01`;
      dateSource = "season";
    }
    if (dateSource !== "listing") report.add("Novinky – datum odvozeno", `${slug}: datum ${date} (${dateLabel(dateSource)}) – článek mimo rubriku nemá datum publikace (${it.url})`);

    // Images → src/assets/news/<slug>/NN.jpg
    const imgs = findAll(page.area, "img");
    const imgMap = new Map();
    let n = 0;
    const plain = text(page.area);
    for (const img of imgs) {
      const src = (img.attrs.src || "").trim();
      if (!src || /^data:/.test(src) || /facebook|pixel|counter|toplist/.test(src)) continue;
      n++;
      const file = `${String(n).padStart(2, "0")}.jpg`;
      const urls = [await bestImageUrl(new URL(src, it.url).href)];
      let ok = null;
      for (const u of urls) {
        const res = await saveImage(u, join(ROOT, `src/assets/news/${slug}/${file}`));
        if (res.ok) {
          ok = res;
          break;
        }
      }
      if (!ok) {
        failedImages.push(`${slug}: ${urls[0]}`);
        n--;
        continue;
      }
      images++;
      imgMap.set(img, { file, alt: ALT_OVERRIDES[`${slug}/${file}`] || altText(img, title, n, imgs.length, plain) });
    }
    // Attachments linked from the article → public/dokumenty/clanky/<slug>/
    const fileMap = new Map();
    for (const l of linksIn(page.area, it.url)) {
      if (!isFile(l.href) || fileMap.has(l.href)) continue;
      if (isPrivateFile(l.href)) { report.add("Novinky – přílohy", `${slug}: ${l.href} se nezveřejňuje (osobní údaje).`); continue; }
      const name = decodeURIComponent(l.href.split("/").pop());
      const ext = (/\.[a-z0-9]+$/i.exec(name)?.[0] || "").toLowerCase();
      const local = `/dokumenty/clanky/${slug}/${slugify(name.replace(/\.[^.]+$/, ""))}${ext}`;
      const res = await saveFile(l.href, join(ROOT, "public" + local));
      if (res.ok) fileMap.set(canon(l.href), local);
      else report.add("Novinky – přílohy", `${slug}: ${l.href} (${res.error})`);
    }

    const md = fixTextTypos(toMarkdown(page.area, {
      base: it.url,
      image: (img) => {
        const m = imgMap.get(img);
        return m ? `![${m.alt.replace(/[[\]]/g, "")}](../../assets/news/${slug}/${m.file})` : "";
      },
      link: (href) => fileMap.get(canon(href)) ?? href,
      iframe: iframeLink,
    }), slug);

    // Match report.
    const lines = text(page.area, { keepLines: true }).split("\n");
    let rep = null;
    const parsed = parseReport({ title, lines });
    if (parsed) {
      rep = parsed.report;
      reports++;
      if (parsed.periodsOrientation === "mismatch") report.add("Novinky – reporty: nesedící třetiny", `${slug}: součet třetin neodpovídá skóre ${parsed.head.titleScore.join(":")} (${it.url})`);
      if (parsed.periodsOrientation === "swapped") report.add("Novinky – reporty: třetiny v opačném pořadí", `${slug}: třetiny zapsány obráceně než skóre v titulku, otočeno na Lány-first (${it.url})`);
      if (rep.goals.length && rep.goals.length !== rep.score[0]) report.add("Novinky – reporty: počet branek ≠ skóre", `${slug}: ${rep.goals.length} střelců vs. ${rep.score[0]} gólů Lán (${it.url})`);
      if (!rep.matchDate && dateSource === "match") rep.matchDate = date;
      if (!rep.matchDate && it.season?.match?.date) rep.matchDate = it.season.match.date;
    } else if (/\d+\s*:\s*\d+\s*$/.test(title) && /l[aá]ny/i.test(title)) {
      report.add("Novinky – reporty bez rozparsovaných řádků", `${slug}: „${title}“ – titulek vypadá jako výsledek, ale chybí řádky Branky/Třetiny/Vyloučení (${it.url})`);
    }

    const meta = CATEGORIES[it.cat] || { category: it.season ? "hc-lany" : "ostatni", team: null };
    const first = [...imgMap.values()][0];
    const excerpt = makeExcerpt(md);
    const fm = ["---", `title: ${yq(title)}`, `date: ${yq(date)}`, `category: ${yq(meta.category)}`, `sourceUrl: ${yq(canon(it.url))}`];
    if (first) fm.push(`cover: ${yq(`../../assets/news/${slug}/${first.file}`)}`);
    if (excerpt) fm.push(`excerpt: ${yq(excerpt)}`);
    if (rep) fm.push(`report: ${JSON.stringify(rep)}`);
    const team = meta.team || it.season?.team || null;
    if (team) fm.push(`team: ${yq(team)}`);
    if (it.season?.seasonId) fm.push(`season: ${yq(it.season.seasonId)}`);
    if (dateSource !== "listing") fm.push(`dateSource: ${yq(dateSource)}`);
    fm.push("---", "");
    await writeText(`src/content/news/${slug}.md`, fm.join("\n") + (md || "*(Článek nemá žádný text.)*") + "\n");
    newsIndex.set(canon(it.url), { slug, date, title, hasReport: !!rep, report: rep || null, season: it.season?.seasonId || null });
  }
  for (const f of failedImages) report.add("Novinky – nestažené obrázky", f);
  return { articles: newsIndex.size, reports, images };
}

const dateLabel = (s) => ({ match: "datum zápasu z rozpisu", title: "datum z titulku/URL", text: "první datum v textu", season: "začátek sezóny – jen přibližně" })[s] || s;

function catFromUrl(url) {
  const m = /\/clanky\/([^/]+)\/[^/]+\.html/.exec(url);
  return m ? m[1] : null;
}

function cleanTitle(t) {
  return t.replace(/\s+/g, " ").replace(/\s+:\s+/g, " : ").trim();
}

// Alt texts written by hand after looking at the pictures (the old site had none or file names).
const ALT_OVERRIDES = {
  "hc-mladotice-hc-lany-3-13/01.jpg": "Týmové foto HC Lány po výhře 13:3 v Mladoticích",
  "winter-classic-2026/01.jpg": "Společné foto hráčů HC Lány a SK Viktoria Nové Strašecí po utkání Winter Classic 2026 na zimním stadionu v Dobříši",
  "pratelske-utkani-po-otevrenym-nebem/01.jpg":
    "Plakát Winter Classic: SK Viktoria Nové Strašecí vs. HC Lány, 17. 1. 2026, 14:30–16:00, zimní stadion Dobříš. Autobus pro hráče a fanoušky odjíždí ve 12:30 ze zastávky v Lánech na náměstí.",
  "sber-zelezneho-srotu-2026/01.jpg":
    "Plakát: Hokejový klub Lány pořádá v sobotu 17. 10. 2026 od 9:00 do 12:00 hodin v Lánech a ve Vašírově tradiční sběr železného šrotu. Prosíme občany, aby sběr připravili před své domy až v sobotu ráno. Po předchozí domluvě rádi pomůžeme s jeho vynošením, kontaktovat nás můžete do pátku 16. 10. 2026 na tel. 731 189 216. Moc děkujeme.",
};

/** Meaningful Czech alt text: the image's own alt/title unless it is just a file name. */
function altText(img, title, n, total, plain) {
  const a = (img.attrs.alt || img.attrs.title || "").trim();
  const fileLike = !a || /\.(jpe?g|png|gif)$/i.test(a) || /^(img|dsc|p\d|image|foto|obr)[\s_-]*\d*/i.test(a) || /^[\w-]+$/.test(a) && /\d/.test(a);
  if (!fileLike) return a;
  if (total === 1 && plain.replace(/\s/g, "").length < 40) return `Plakát: ${title}`;
  return total === 1 ? `Foto k článku „${title}“` : `Foto ${n} k článku „${title}“`;
}

function iframeLink(node) {
  const src = (node.attrs.src || "").trim();
  if (!src) return "";
  const yt = /youtube(?:-nocookie)?\.com\/embed\/([\w-]+)/.exec(src);
  if (yt) return `[Video na YouTube](https://www.youtube.com/watch?v=${yt[1]})`;
  if (/maps\.google|google\.com\/maps/.test(src)) return `[Mapa](${src.replace(/&output=embed/, "")})`;
  if (/gamestats/.test(src)) return `[Data na GameStats](${src})`;
  if (/facebook/.test(src)) return "";
  return `[Vložený obsah](${src})`;
}

function makeExcerpt(md) {
  const para = md
    .split("\n\n")
    .map((p) => p.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*#>|\\]/g, "").replace(/\s+/g, " ").trim())
    .find((p) => p.length > 30 && !/^(branky|třetiny|vyloučení)/i.test(p) && !/^-+$/.test(p));
  if (!para) return null;
  return para.length > 220 ? para.slice(0, 217).replace(/\s+\S*$/, "") + "…" : para;
}

// Obvious typos in article bodies (only unambiguous misspellings; each fix is reported).
const TEXT_TYPOS = [[/komtumov/g, "kontumov"]];
function fixTextTypos(md, slug) {
  let out = md;
  for (const [re, to] of TEXT_TYPOS) {
    if (re.test(out)) report.add("Opravené překlepy", `článek ${slug}: „${re.source}“ → „${to}“`);
    re.lastIndex = 0;
    out = out.replace(re, to);
  }
  return out;
}
