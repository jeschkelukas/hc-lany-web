// Season archive: crawl "HC LÁNY V UPLYNULÝCH SEZÓNÁCH" and every season sub-page,
// convert the tables and write data/seasons/index.json + data/seasons/<id>.json.
import { readPage, linksIn, isInternal, isFile, canon } from "./crawl.mjs";
import { findAll, find, text } from "./lib/html.mjs";
import { toMarkdown } from "./lib/markdown.mjs";
import { analyzeTable, norm } from "./lib/tables.mjs";
import { SITE, ROOT, writeJson, report, slugify, parseCzDate, isPrivateFile } from "./lib/util.mjs";
import { saveFile, saveImage, bestImageUrl } from "./lib/images.mjs";
import { parseSchedule, parseStandings, parseScoring, parseGoalies, parseRoster, parseTrainings, rawTable } from "./seasons-parse.mjs";
import { isOurTeam } from "./lib/names.mjs";
import { addPdfMatches } from "./pdf-matches.mjs";

const ARCHIVE = `${SITE}/clanky/hc-lany-v-uplynulych-sezonach.html`;
const FIRST = 2006;
const CURRENT = 2026;

// Pages that are navigation, not content.
const NAV = /hc-lany-v-uplynulych-sezonach|\/clanky\/sezona-\d{4}|^https:\/\/hclany\.estranky\.cz\/?$|admin\.php/;

const label = (y) => `${y}/${String(y + 1).slice(2)}`;
const sid = (y) => `${y}-${String(y + 1).slice(2)}`;

/** Results for the other modules (match report URLs found in schedules, attachments). */
export const seasonLinks = { reportUrls: new Map(), extraArticles: new Map(), files: [], dataPages: new Set() };

export async function migrateSeasons() {
  const page = await readPage(ARCHIVE);
  const seasonLinksFound = new Map();
  const tournamentsFound = [];
  for (const l of linksIn(page.area, ARCHIVE)) {
    const m = /sezona-(\d{4})[-_](\d{4})/.exec(l.href);
    if (m) {
      seasonLinksFound.set(Number(m[1]), { url: canon(l.href), text: l.text });
      const t = /(\d{4})\s*\/\s*(\d{4})/.exec(l.text);
      if (t && (Number(t[1]) !== Number(m[1]) || Number(t[2]) !== Number(m[2]))) {
        report.add("Opravené překlepy", `Archiv sezón: odkaz „${l.text}“ vede na sezónu ${m[1]}/${m[2]} → popisek „SEZÓNA ${m[1]}/${m[2]}“ (${ARCHIVE})`);
      }
    } else if (/turnaj/i.test(l.text)) tournamentsFound.push({ url: canon(l.href), text: l.text });
  }
  const covidNote = /2020\/2021[^<]*COVID/i.test(text(page.area)) ? "Sezóna se neodehrála kvůli pandemii covid-19." : null;

  const index = [];
  const written = [];
  for (let y = FIRST; y <= CURRENT; y++) {
    const id = sid(y);
    if (y === CURRENT) {
      index.push({ id, label: label(y), status: "current", note: "Aktuální sezóna – data z GameStats." });
      continue;
    }
    if (y === 2020) {
      index.push({ id, label: label(y), status: "cancelled", note: covidNote || "Sezóna se neodehrála (covid-19)." });
      continue;
    }
    const link = seasonLinksFound.get(y);
    if (!link) {
      index.push({ id, label: label(y), status: "missing", note: "Starý web nemá stránku této sezóny." });
      report.add("Sezóny", `${label(y)}: na starém webu chybí stránka sezóny → status "missing".`);
      continue;
    }
    const season = await buildSeason(id, label(y), link.url);
    if (!season) {
      index.push({ id, label: label(y), status: "missing", note: "Stránku sezóny se nepodařilo načíst.", sourceUrl: link.url });
      continue;
    }
    // Bechyně tournaments: I. ročník 27. 2. 2011 (2010/11), II. ročník 25. 2. 2012 (2011/12).
    for (const t of tournamentsFound) {
      const year = /\bii\./i.test(t.text) ? 2011 : /\bi\./i.test(t.text) ? 2010 : null;
      if (year === y) {
        const tour = await buildTournament(t, id);
        if (tour) (season.tournaments ||= []).push(tour);
      }
    }
    addPdfMatches(season);
    const nMatches = season.competitions.reduce((a, c) => a + c.matches.length, 0);
    const empty = season.competitions.every((c) => !c.matches.length && !c.scoring && !c.standings && !c.roster);
    await writeJson(`data/seasons/${id}.json`, season);
    written.push({ id, comps: season.competitions.map((c) => `${c.id}(${c.matches.length}z${c.standings ? ",tab" : ""}${c.scoring ? ",kb" : ""}${c.roster ? ",soup" : ""}${c.goalies ? ",brank" : ""}${c.trainings ? ",tren" : ""})`), nMatches });
    index.push({ id, label: label(y), status: "archived", sourceUrl: link.url, ...(empty ? { note: "Stránka sezóny neobsahuje žádné tabulky." } : {}) });
  }
  await writeJson("data/seasons/index.json", index);
  return { index, written };
}

// ---------------------------------------------------------------- crawling one season

/** Crawl a page and its content sub-pages (depth-limited). */
async function crawl(url, depth, linkText, seen, ctx) {
  url = canon(url);
  if (seen.has(url)) return null;
  seen.add(url);
  const page = await readPage(url);
  if (!page.ok) {
    report.add("Sezóny – nedostupné stránky", `${ctx.seasonId}: „${linkText}“ ${url} → HTTP ${page.status}`);
    return { url, label: linkText, ok: false, children: [], tables: [], files: [], externals: [] };
  }
  const node = { url, label: linkText, title: page.title, ok: true, page, children: [], tables: [], files: [], externals: [] };
  seasonLinks.dataPages.add(url);
  if (!page.area) {
    report.add("Sezóny – prázdné stránky", `${ctx.seasonId}: „${linkText || page.title}“ ${url} – stránka nemá žádný obsah.`);
    return node;
  }
  node.tables = findAll(page.area, "table").filter((t) => !find(t, "table"));
  const tableNodes = new Set(node.tables);
  const resultLinks = new Set();
  // Links in table cells whose text is a score point to match reports; others (tournament days) are followed.
  for (const t of node.tables)
    for (const a of findAll(t, "a")) {
      const tx = text(a);
      if (/^\s*\d{1,2}\s*:\s*\d{1,2}/.test(tx)) resultLinks.add(a);
      // "14.8" typed instead of "14:8", confirmed by the article URL ("…--14-8.html").
      const d = /^\s*(\d{1,2})\.(\d{1,2})\s*$/.exec(tx);
      if (d && new RegExp(`-${d[1]}-${d[2]}\\.html$`).test(a.attrs.href || "")) resultLinks.add(a);
    }
  for (const l of linksIn(page.area, url)) {
    if (!isInternal(l.href)) {
      if (!/^mailto:/.test(l.href)) node.externals.push({ title: l.text || l.href, url: l.href });
      continue;
    }
    if (isFile(l.href)) {
      node.files.push({ title: l.text, url: canon(l.href) });
      continue;
    }
    if (NAV.test(l.href) || !/\/clanky\//.test(l.href)) continue;
    if (resultLinks.has(l.node)) {
      // A link from a schedule result cell: a match report article (handled as news).
      seasonLinks.reportUrls.set(canon(l.href), { seasonId: ctx.seasonId });
      continue;
    }
    if (depth >= 3) continue;
    const child = await crawl(l.href, depth + 1, l.text, seen, ctx);
    if (child) node.children.push(child);
  }
  return node;
}

const COMP_RULES = [
  [/amhl/i, "amhl-slany", "HC Lány", "AMHL Slaný"],
  [/bnb/i, "bnb-cup", "HC Lány", "BNB Cup Rakovník"],
  [/dorost/i, "dorost", "HC Lány dorost", null],
  [/žáci|zaci|žák|přípravk|pripravk/i, "zaci", "HC Lány žáci", null],
  [/["“„]?\bA\b["”]?|mužstvo\s*["“„]?A|muzstv[oa]-a|lany-a|lany--a/i, "a", "HC Lány A", null],
  [/["“„]?\bB\b["”]?|mužstvo\s*["“„]?B|muzstv[oa]-b|lany-b|lany--b/i, "b", "HC Lány B", null],
];

function compIdentity(labelText, url) {
  const s = `${labelText} ${url.replace(/^.*\/clanky\//, "")}`;
  for (const [re, id, team, league] of COMP_RULES) if (re.test(s)) return { id, team, league };
  return { id: slugify(labelText) || "hlavni", team: "HC Lány", league: null };
}

function flatten(node) {
  const out = [];
  const rec = (n) => {
    out.push(n);
    n.children.forEach(rec);
  };
  rec(node);
  return out;
}

async function buildSeason(id, lbl, url) {
  const ctx = { seasonId: id, caps: new Set(), ambiguousNames: new Set(), birthDropped: new Set(), droppedRows: new Set() };
  const root = await crawl(url, 0, "season", new Set(), ctx);
  if (!root || !root.ok) return null;
  const season = { id, label: lbl, sourceUrl: url, competitions: [] };
  const intro = pageText(root);
  if (intro) season.intro = intro;

  // Hubs: season → team pages → leaf pages. Newer seasons link the leaves directly.
  const hubs = root.children.filter((c) => c.ok && c.children.length && !c.tables.length);
  const groups = hubs.length ? hubs.map((h) => ({ hub: h, nodes: flatten(h).slice(1) })) : [{ hub: null, nodes: root.children }];
  // Leaves linked directly from the season page next to hubs.
  const direct = hubs.length ? root.children.filter((c) => !hubs.includes(c)) : [];
  if (direct.some((d) => d.tables.length)) groups.push({ hub: null, nodes: direct });

  for (const g of groups) {
    const ident = g.hub ? compIdentity(g.hub.label || g.hub.title, g.hub.url) : { id: "hlavni", team: "HC Lány", league: null };
    if (!g.hub) {
      // Single-team seasons (2019/20+): the league comes from the page text.
      const lg = guessLeague(g, id);
      ident.id = lg === "BNB Cup Rakovník" ? "bnb-cup" : lg === "AMHL Slaný" ? "amhl-slany" : "muzi";
      if (!lg) report.add("Sezóny – neznámá soutěž", `${id}: stránka sezóny neuvádí název soutěže → league: null, id "muzi" (${url}).`);
    }
    const comp = { id: ident.id, team: ident.team, league: ident.league, matches: [], standings: null, scoring: null, goalies: null, roster: null, trainings: null, extraTables: [] };
    const notes = [];
    const attachments = [];
    const hubNodes = g.hub ? [g.hub] : [];
    for (const n of [...hubNodes, ...g.nodes]) {
      if (!n.ok) continue;
      ctx.sourceUrl = n.url;
      for (const f of n.files) { const a = await attachment(f, id); if (a) attachments.push(a); }
      // Result tables published as pictures (e.g. 4th MOP youth tournament 2010/11).
      if (n.page?.area && n !== g.hub) {
        for (const img of findAll(n.page.area, "img")) {
          const src = img.attrs.src && new URL(img.attrs.src, n.url).href;
          if (!src || !/hclany\.estranky\.cz\/img\//.test(src)) continue;
          const name = slugify(decodeURIComponent(src.split("/").pop()).replace(/\.[^.]+$/, ""));
          const local = `dokumenty/archiv/${id}/${name}.jpg`;
          const full = await bestImageUrl(src);
          let r = await saveImage(full, `${ROOT}/public/${local}`);
          if (!r.ok) r = await saveImage(src, `${ROOT}/public/${local}`);
          if (r.ok) attachments.push({ title: `${cap(n.label || n.title)} (obrázek)`, file: "/" + local, bytes: r.bytes });
        }
      }
      for (const e of n.externals) if (!/sejdemse|sejdemese|facebook/.test(e.url)) attachments.push({ title: e.title, url: e.url });
      const txt = pageText(n);
      const isReportLike = !n.tables.length && n !== g.hub && n.page && /\d+\s*:\s*\d+/.test(n.label || "");
      if (txt && !isReportLike && n.tables.length === 0 && n !== g.hub && n.children.length === 0) {
        // Text-only sub-page (e.g. "Vznik a činnost" of the youth team, or a stand-alone article).
        if (/aktivit|soustředění|přátelské|hobby|cup|turnaj|komentář/i.test(n.label + " " + n.title) && txt.length > 400) {
          seasonLinks.extraArticles.set(n.url, { seasonId: id, label: n.label, team: comp.team });
          seasonLinks.dataPages.delete(n.url);
        } else notes.push(`### ${cap(n.label || n.title)}\n\n${txt}`);
      } else if (txt && n === g.hub) notes.unshift(txt);
      else if (txt && n.tables.length) notes.push(`### ${cap(n.label || n.title)}\n\n${txt}`);
      if (!n.tables.length && !txt && n !== g.hub && !n.children.length) {
        report.add("Sezóny – prázdné stránky", `${id} ${comp.team}: „${n.label}“ ${n.url} – bez tabulek i textu.`);
      }
      for (const tableNode of n.tables) {
        const t = analyzeTable(tableNode, { pageLabel: `${n.label} ${n.title}`, baseUrl: n.url });
        if (!t.body.length && !t.header) continue;
        t.headingBefore = headingBefore(tableNode);
        applyTable(t, n, comp, ctx);
      }
    }
    // League name from table titles / page text.
    if (!comp.league) comp.league = guessLeague(g, id);
    if (notes.length) comp.notes = notes.join("\n\n");
    if (attachments.length) comp.attachments = attachments;
    // Link match reports.
    for (const m of comp.matches) {
      if (m._reportUrl) {
        m.reportSourceUrl = canon(m._reportUrl);
        seasonLinks.reportUrls.set(m.reportSourceUrl, { seasonId: id, match: m, team: comp.team });
      }
      delete m._reportUrl;
    }
    if (comp.matches.length && !comp.matches.some((m) => m.home === "HC Lány" || m.away === "HC Lány")) {
      report.add("Sezóny – podivnosti", `${id} ${comp.team}: v rozpisu není „HC Lány“ ani v jednom zápase.`);
    }
    season.competitions.push(comp);
  }
  // Unique competition ids.
  const used = new Map();
  for (const c of season.competitions) {
    const n = (used.get(c.id) || 0) + 1;
    used.set(c.id, n);
    if (n > 1) c.id = `${c.id}-${n}`;
  }
  for (const s of ctx.caps) report.add("Sezóny – velká písmena v názvech týmů", `${id}: ${s}`);
  for (const s of ctx.ambiguousNames) report.add("Sezóny – nejistá jména hráčů (pořadí jméno/příjmení)", `${id}: ${s}`);
  for (const s of ctx.droppedRows) report.add("Sezóny – vynechané řádky (nejsou hráči)", `${id}: „${s}“ (věta v tabulce soupisky, obsahuje soukromý telefon – vynecháno)`);
  for (const s of ctx.birthDropped) report.add("Sezóny – vynechaná data narození (soukromí)", `${id}: ${s}`);
  if (ctx.inferredYears) report.add("Sezóny – doplněný rok u data", `${id}: ${ctx.inferredYears}× datum bez roku, rok doplněn podle sezóny (VII–XII = 1. rok, I–VI = 2. rok).`);
  return season;
}

const cap = (s) => (s || "").charAt(0).toUpperCase() + (s || "").slice(1).toLowerCase();

function guessLeague(g, id) {
  const texts = [];
  for (const n of [g.hub, ...g.nodes].filter(Boolean)) {
    if (!n.ok || !n.page?.area) continue;
    texts.push(text(n.page.area));
    for (const e of n.externals) texts.push(e.url);
  }
  const all = texts.join(" ");
  if (/BNB|leaguerepublic|II\. liga/i.test(all) && Number(id.slice(0, 4)) >= 2019) return "BNB Cup Rakovník";
  if (/amhl/i.test(all)) return "AMHL Slaný";
  if (/MOP\s+dorost/i.test(all)) return "MOP dorostu";
  if (/MOP\s+(mužů|můžů|muzu)|Rozlosování MOP/i.test(all)) return "MOP mužů";
  if (/MOP|meziokresní přebor/i.test(all)) return "Meziokresní přebor";
  return null;
}

/** Non-table text of a page as Markdown (tables removed), or "". */
function pageText(n) {
  if (!n.page?.area) return "";
  const clone = { ...n.page.area, children: stripTables(n.page.area.children) };
  const md = toMarkdown(clone, { base: n.url, image: () => "" })
    .split("\n\n")
    .filter((p) => !/^\[?(zpět|ZPĚT|zpet)\]?/.test(p.replace(/\*/g, "").trim()))
    .filter((p) => !/^\[[^\]]+\]\([^)]+\)$/.test(p.replace(/\*\*/g, "").trim())) // bare navigation links
    .filter((p) => {
      // Headings that only repeat the season / team name, and empty "-" paragraphs.
      const t = p.replace(/^>\s?/gm, "").replace(/[*\\#_]/g, "").replace(/\s+/g, " ").trim();
      if (/^(\[[^\]]*\]\([^)]*\)\s*)+$/.test(t)) return false; // navigation links only
      if (p.split("\n").every((l) => /^\s*([-*]|\d+\.)\s+\**\[[^\]]*\]\([^)]*\)\**[^\[\]()]{0,20}$/.test(l))) return false; // list of links
      if (t.length < 80 && !/[.!?:]$/.test(t) && (/^\*\*.*\*\*$/.test(p.trim()) || t === t.toUpperCase())) return false; // page heading repeated
      if (/^###\s/.test(p.trim())) return false; // section headings from the old layout
      // Navigation menu of a team hub: list items that are links or short labels without digits.
      if (/^\s*[-*]\s/.test(p) && p.split("\n").every((l) => {
        const x = l.replace(/\]\([^)]*\)/g, "]").replace(/[-*[\]\s]+/g, " ").trim();
        return !x || (x.length <= 45 && !/\d/.test(x) && !/[.!?]$/.test(x));
      })) return false;
      if (!t || /^[-–—.\s]+$/.test(t)) return false;
      if (/^(sezóna\s*)?\d{4}\s*\/\s*\d{4}$/i.test(t)) return false;
      if (/^hc\s+lány\b.{0,30}$/i.test(t) && !/[.!?]$/.test(t)) return false;
      return true;
    })
    .filter((p, _, all) => all.filter((q) => q === p).length < 3) // layout residue repeated in cells
    .join("\n\n")
    .trim();
  return md.replace(/\\\.$/, "").trim();
}

function stripTables(children) {
  return children
    .filter((c) => !(c.type === "el" && c.tag === "table"))
    .map((c) => (c.type === "el" ? { ...c, children: stripTables(c.children) } : c));
}

async function attachment(f, seasonId) {
  if (isPrivateFile(f.url)) {
    report.add("Sezóny – přílohy", `${seasonId}: příloha „${f.title}“ ${f.url} se nezveřejňuje (osobní údaje, např. data narození).`);
    return null;
  }
  const name = decodeURIComponent(f.url.split("/").pop());
  const fileId = /\/file\/(\d+)\//.exec(f.url)?.[1];
  const local = `dokumenty/archiv/${seasonId}/${fileId ? fileId + "-" : ""}${slugify(name.replace(/\.[^.]+$/, ""))}${(/\.[a-z0-9]+$/i.exec(name)?.[0] || "").toLowerCase()}`;
  const res = await saveFile(f.url, `${ROOT}/public/${local}`);
  if (!res.ok) {
    report.add("Sezóny – přílohy", `${seasonId}: příloha „${f.title}“ ${f.url} se nepodařilo stáhnout (${res.error}).`);
    return { title: f.title, url: f.url };
  }
  seasonLinks.files.push({ seasonId, title: f.title, file: "/" + local, bytes: res.bytes });
  return { title: cap(f.title), file: "/" + local, bytes: res.bytes };
}

function applyTable(t, n, comp, ctx) {
  const title = t.title || cap(n.label || n.title);
  switch (t.kind) {
    case "schedule": {
      // Tournament-day pages (MOP dorostu): the date is in the link text or the table title.
      const dayDate = parseCzDate(n.label || "") || parseCzDate(t.title || "");
      ctx.defaultDate = dayDate && !/rozpis/i.test(n.label) ? dayDate : null;
      const tm = /(\d+)\.\s*turnaj/i.exec(`${t.title} ${n.title}`);
      ctx.tournamentLabel = tm ? `${tm[1]}. turnaj` : ctx.defaultDate ? `turnaj ${n.label}` : null;
      const { matches, issues } = parseSchedule(t, ctx);
      for (const d of ctx.dottedScores || []) report.add("Opravené překlepy", `${ctx.seasonId} ${comp.team}: výsledek „${d}“ v rozpisu → ${d.replace(".", ":")} (potvrzeno adresou reportu) (${n.url})`);
      ctx.dottedScores = [];
      ctx.defaultDate = null;
      ctx.tournamentLabel = null;
      // Tournament days of other teams: keep our matches, the full table verbatim.
      const ours = matches.filter((m) => isOurTeam(m.home) || isOurTeam(m.away) || m.home === "HC Lány" || m.away === "HC Lány");
      if (!ours.length) {
        // No match of ours (e.g. a list of tournament days with dates/venues): keep the table verbatim.
        comp.extraTables.push(rawTable(t, title, ctx));
        report.add("Sezóny – tabulky bez zápasů HC Lány (extraTables)", `${ctx.seasonId} ${comp.team}: tabulka „${title}“ neobsahuje zápasy HC Lány (termíny a místa turnajů nebo výsledky ostatních týmů) – celá uložena do extraTables (${n.url}).`);
        break;
      }
      if (ours.length < matches.length) comp.extraTables.push(rawTable(t, title, ctx));
      comp.matches.push(...ours);
      for (const m of ours) if (/^HC Lány \S/.test(m.home) && /^HC Lány \S/.test(m.away)) report.add("Sezóny – derby A × B", `${ctx.seasonId} ${comp.team}: ${m.date} ${m.home} – ${m.away} ${m.rawResult} – obě strany jsou naše týmy, v home/away ponecháno „HC Lány A“/„HC Lány B“ (${n.url}).`);
      for (const i of issues) report.add("Sezóny – nerozpoznané řádky rozpisu", `${ctx.seasonId} ${comp.team} (${n.url}): ${i}`);
      break;
    }
    case "standings": {
      const rows = parseStandings(t, ctx);
      if (!rows.length) return void comp.extraTables.push(rawTable(t, title, ctx));
      if (comp.standings) {
        // Several tables (intermediate + final, or two groups): keep the extra ones verbatim.
        comp.extraTables.push(rawTable(t, title, ctx));
        report.add("Sezóny – více tabulek", `${ctx.seasonId} ${comp.team}: další tabulka „${title}“ uložena do extraTables (${n.url}).`);
      } else {
        comp.standings = rows;
        if (t.title && /po\s*\d+\.\s*kole|průběžn|po \d+\. turnaji/i.test(t.title)) comp.standingsNote = t.title;
        // A heading right above the table ("KONEČNÁ TABULKA - 2. skupina") tells final vs. interim.
        else if (!t.title && t.headingBefore) comp.standingsNote = t.headingBefore;
      }
      break;
    }
    case "scoring": {
      const rows = parseScoring(t, ctx);
      if (!rows.length) return void comp.extraTables.push(rawTable(t, title, ctx));
      if (comp.scoring) comp.extraTables.push(rawTable(t, title, ctx));
      else comp.scoring = rows;
      // Goal matrix (2008/09 A): keep the per-round table too.
      if (t.header && t.header.filter((h) => /^\d+\.$/.test(h.trim())).length > 3) comp.extraTables.push(rawTable(t, title, ctx));
      break;
    }
    case "goalies": {
      const rows = parseGoalies(t, ctx);
      if (rows.length) comp.goalies = [...(comp.goalies || []), ...rows];
      else comp.extraTables.push(rawTable(t, title, ctx));
      break;
    }
    case "roster": {
      const rows = parseRoster(t, ctx);
      if (rows.length) comp.roster = [...(comp.roster || []), ...rows];
      else comp.extraTables.push(rawTable(t, title, ctx));
      // Keep coaches / staff lines verbatim if present.
      const staff = t.body.filter((r) => r.cells.some((c) => /trenér|vedoucí|asistent/i.test(c)));
      if (staff.length) comp.staff = staff.map((r) => r.cells.filter(Boolean).join(" – "));
      break;
    }
    case "training": {
      const rows = parseTrainings(t, ctx);
      if (rows.length) comp.trainings = [...(comp.trainings || []), ...rows];
      else comp.extraTables.push(rawTable(t, title, ctx));
      break;
    }
    default:
      comp.extraTables.push(rawTable(t, title, ctx));
  }
}

// ---------------------------------------------------------------- Bechyně tournaments

async function buildTournament(link, seasonId) {
  const ctx = { seasonId, caps: new Set(), ambiguousNames: new Set(), birthDropped: new Set() };
  const root = await crawl(link.url, 1, link.text, new Set(), ctx);
  if (!root?.ok) return null;
  const title = cap(root.title || link.text).replace(/a\. bechyně|antonína bechyně/i, (m) => m.replace(/^a/, "A").replace(/^antonína bechyně/i, "Antonína Bechyně"));
  const tour = { title: niceTitle(root.title || link.text), date: null, matches: [], standings: null, extraTables: [], sourceUrl: link.url };
  const texts = [];
  const attachments = [];
  for (const n of flatten(root)) {
    if (!n.ok) continue;
    for (const f of n.files) { const a = await attachment(f, seasonId); if (a) attachments.push(a); }
    for (const e of n.externals) attachments.push({ title: cap(e.title), url: e.url });
    const txt = pageText(n);
    if (txt && n !== root) texts.push(`### ${cap(n.label || n.title)}\n\n${txt}`);
    else if (txt) texts.unshift(txt);
    ctx.sourceUrl = n.url;
    for (const tn of n.tables) {
      const t = analyzeTable(tn, { pageLabel: `${n.label} ${n.title}`, baseUrl: n.url });
      const ttl = t.title || cap(n.label);
      if (t.kind === "schedule" || /odehran|rozpis/i.test(n.label)) {
        const { matches } = parseSchedule(t, ctx);
        if (matches.length && /odehran/i.test(n.label + n.title)) tour.matches.push(...matches);
        else tour.extraTables.push(rawTable(t, ttl, ctx));
        if (matches.length && !/odehran/i.test(n.label + n.title)) tour.extraTables.at(-1).title = ttl;
      } else if (t.kind === "standings" && !tour.standings) {
        tour.standings = parseStandings(t, ctx);
      } else tour.extraTables.push(rawTable(t, ttl, ctx));
    }
  }
  const all = texts.join("\n");
  const d = /(\d{1,2}\.\s*\d{1,2}\.\s*20\d\d)/.exec(all + " " + root.url + " " + attachments.map((a) => a.url || "").join(" "));
  if (d) tour.date = parseCzDate(d[1]);
  else {
    const u = /(\d{1,2})\.(\d{1,2})\.(20\d\d)/.exec(attachments.map((a) => a.url || "").join(" "));
    if (u) tour.date = parseCzDate(`${u[1]}.${u[2]}.${u[3]}`);
  }
  if (texts.length) tour.text = texts.join("\n\n");
  if (attachments.length) tour.attachments = attachments;
  if (!tour.matches.length) report.add("Turnaje o putovní pohár A. Bechyně", `${tour.title}: výsledky zápasů nejsou v HTML tabulce (${link.url}).`);
  return tour;
}

function niceTitle(t) {
  return t
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/\b(i|ii|iii)\./gi, (m) => m.toUpperCase())
    .replace(/antonína bechyně|a\. bechyně/g, (m) => m.split(" ").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "));
}

/** The last short table heading ("KONEČNÁ TABULKA OP") before a table inside its page. */
function headingBefore(table) {
  let root = table;
  while (root.parent && !(root.parent.attrs && /editor-area/.test(root.parent.attrs.class || ""))) root = root.parent;
  root = root.parent || root;
  let last = null;
  const rec = (node) => {
    for (const c of node.children || []) {
      if (c === table) return true;
      if (c.type === "el" && c.tag === "table") continue;
      if (c.type === "el" && /^(p|h[1-6]|div|strong|b|span)$/.test(c.tag) && !c.children.some((k) => k.type === "el" && /^(p|div|table|h[1-6])$/.test(k.tag))) {
        const t = text(c).trim();
        if (t && t.length < 80 && /tabulk|pořadí|umístění/i.test(t)) last = t;
        if (findAll(c, (x) => x === table).length) return true;
        continue;
      }
      if (c.type === "el" && rec(c)) return true;
    }
    return false;
  };
  rec(root);
  return last;
}
