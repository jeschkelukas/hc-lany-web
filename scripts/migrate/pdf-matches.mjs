// Match results that exist only in PDF attachments ("HLÁŠENÍ O KONÁNÍ TURNAJE" of the youth
// tournaments): extracted with the `pdftotext` command line tool (poppler) when it is installed.
// Without it the step is skipped and noted in the migration report; no npm dependency.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { ROOT, report } from "./lib/util.mjs";
import { normalizeTeam, isOurTeam } from "./lib/names.mjs";

let available = null;
function hasPdftotext() {
  if (available === null) available = !spawnSync("pdftotext", ["-v"], { encoding: "utf8" }).error;
  return available;
}

// Team names as the tournament sheets write them (some PDFs lose "ř" or all diacritics).
const TEAMS = [
  [/l[aá]ny/i, "HC Lány"],
  [/ho\s?[rřf]?\s?ovice/i, "Hořovice"],
  [/kralovice/i, "Kralovice"],
  [/[zž]ebr[aá]k/i, "Žebrák"],
  [/beroun|ber\.?\s*lvice/i, "Berounské Lvice"],
];
const team = (s) => TEAMS.find(([re]) => re.test(s))?.[1] ?? normalizeTeam(s.trim());

/** Parse one tournament sheet. Returns { round, date, venue, matches } or null. */
export function parseTournamentPdf(path, fallbackDate = null) {
  if (!hasPdftotext()) return null;
  const r = spawnSync("pdftotext", ["-layout", "-enc", "UTF-8", path, "-"], { encoding: "utf8" });
  if (r.status !== 0 || !r.stdout) return null;
  const lines = r.stdout.split("\n");
  if (!/HL[AÁ]\S*EN[IÍ] O KON[AÁ]N[IÍ]|kdo\s*-?\s*s\s*k[yý]m|KDO\s+s\s+K[YÝ]M/i.test(r.stdout)) return null;
  const head = lines.slice(0, 8).join("\n");
  const dm = /(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}|\d{2})\b/.exec(head);
  let date = fallbackDate;
  if (dm) {
    const y = dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3]);
    date = `${y}-${dm[2].padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
  }
  const rm = /(\d+)\.\s*turna[ij]/i.exec(head);
  const vm = /-\s*(ZS\s+[^\n]+?)\s*$/m.exec(head);
  const venue = vm ? vm[1].replace(/Ho\s?[rřf]?\s?ovice/i, "Hořovice") : null;
  const matches = [];
  // "1 /1  8:00 h.  ŽEBRÁK : LÁNY  4 : 5  0 : 1  3 : 1  1 : 3" or "2.  09.00  Kralovice : Lány  1:3  0:1,1:2,0:0"
  const re = /^\s*(\d+)\s*(?:\/\s*(\d+)|\.)\s+(\d{1,2})[:.](\d{2})(?:\s*h\.)?\s+(.+?)\s+:\s+(.+?)\s{2,}(\d+)\s*:\s*(\d+)(.*)$/;
  for (const line of lines) {
    const m = re.exec(line);
    if (!m) continue;
    const rest = m[9] || "";
    const kont = /kontuma|K\s?O\s?N\s?T\s?U\s?M/i.test(rest);
    const periods = [...rest.matchAll(/(\d+)\s*:\s*(\d+)/g)].map((p) => [Number(p[1]), Number(p[2])]);
    const match = {
      round: rm ? `${rm[1]}. turnaj` : null,
      date,
      time: `${m[3].padStart(2, "0")}:${m[4]}`,
      home: team(m[5]),
      away: team(m[6]),
      score: [Number(m[7]), Number(m[8])],
      scoreNote: kont ? "kont." : null,
      venue,
      rawResult: `${m[7]}:${m[8]}${kont ? " kont." : ""}`,
    };
    if (periods.length === 3) match.periods = periods;
    matches.push(match);
  }
  return matches.length ? { round: rm ? `${rm[1]}. turnaj` : null, date, venue, matches } : null;
}

/**
 * Add PDF-only results to a season: competitions get our matches (when the HTML schedule does not
 * already have that match), tournaments get all matches. Mutates the season object.
 */
export function addPdfMatches(season) {
  const pdfs = (o) => (o.attachments || []).filter((a) => a.file && /\.pdf$/i.test(a.file));
  const anyPdf = [...season.competitions, ...(season.tournaments || [])].some((o) => pdfs(o).length);
  if (!anyPdf) return 0;
  if (!hasPdftotext()) {
    report.add("Sezóny – výsledky z PDF", `${season.id}: nástroj pdftotext není nainstalovaný – výsledky turnajů z PDF příloh nebyly načteny.`);
    return 0;
  }
  let added = 0;
  const same = (a, b) => a.date === b.date && a.home === b.home && a.away === b.away;
  for (const comp of season.competitions) {
    const before = added;
    for (const a of pdfs(comp)) {
      const res = parseTournamentPdf(join(ROOT, "public", a.file));
      if (!res) continue;
      const ours = res.matches.filter((m) => isOurTeam(m.home) || isOurTeam(m.away));
      const fresh = ours.filter((m) => !comp.matches.some((x) => same(x, m)));
      for (const m of fresh) m.note = `výsledek z PDF ${a.title || a.file.split("/").pop()}`;
      comp.matches.push(...fresh);
      added += fresh.length;
      if (fresh.length) report.add("Sezóny – výsledky z PDF", `${season.id} ${comp.team}: ${fresh.length} zápasů z PDF ${a.file} (${res.round || "turnaj"}, ${res.date || "datum neznámé"}).`);
    }
    if (added > before) comp.matches.sort((x, y) => (x.date || "9999").localeCompare(y.date || "9999") || (x.time || "").localeCompare(y.time || ""));
  }
  for (const t of season.tournaments || []) {
    for (const a of pdfs(t)) {
      const res = parseTournamentPdf(join(ROOT, "public", a.file), t.date || null);
      if (!res) continue;
      const fresh = res.matches.filter((m) => !(t.matches || []).some((x) => same(x, m)));
      for (const m of fresh) {
        m.round = null;
        if (!res.venue && t.venue) m.venue = t.venue;
      }
      (t.matches ||= []).push(...fresh);
      added += fresh.length;
      if (fresh.length) report.add("Sezóny – výsledky z PDF", `${season.id} ${t.title}: ${fresh.length} zápasů z PDF ${a.file}.`);
    }
  }
  return added;
}
