// Table → typed data converters for the season archive (ArchiveMatch, ArchiveStanding, …).
import { norm, col } from "./lib/tables.mjs";
import { normalizeTeam, normalizePlayer, isOurTeam, ourTeamSuffix } from "./lib/names.mjs";
import { parseCzDate, parseTime, report } from "./lib/util.mjs";

const SCORE = /^(\d{1,2})\s*:+\s*(\d{1,2})\b\s*(.*)$/;
const TIME_ONLY = /^(od\s*)?(\d{1,2})[:.](\d{2})(\s*(hod\.?|h))?(\s*[-–]\s*\d{1,2}[:.]\d{2}(\s*hod\.?)?)?$/i;
const DATE_RE = /\d{1,2}\s*\.\s*\d{1,2}\s*\./;
const DAY_RE = /^(po|út|ut|st|čt|ct|pá|pa|so|ne|pondělí|úterý|středa|čtvrtek|pátek|sobota|neděle)\.?$/i;
const ROUND_RE = /(\d+|\b[IVX]+)\s*\.\s*(kolo|turnaj|zápas|utkání)|semifin|finále|finale|o\s*\d+\.\s*místo|čtvrtfin|play\s*-?off|skupina/i;

/** Season year rule: months Jul–Dec belong to the first year, Jan–Jun to the second. */
export function seasonYear(seasonId, month) {
  const y1 = Number(seasonId.slice(0, 4));
  return month >= 7 ? y1 : y1 + 1;
}

/** Date from a cell, filling a missing year from the season. Returns { date, inferredYear }. */
export function cellDate(s, seasonId) {
  if (!s) return { date: null };
  // Date ranges ("1.-2.12.", "7. - 9. 12. 2012"): no single match date.
  if (/\d{1,2}\.?\s*[-–]\s*\d{1,2}\.\s*\d{1,2}\./.test(s)) return { date: null, range: s.trim() };
  const full = parseCzDate(s);
  if (full && /\d{1,2}\s*\.\s*\d{1,2}\s*\.\s*\d{2,4}/.test(s)) {
    // Sanity: the year must belong to the season.
    const y = Number(full.slice(0, 4));
    const y1 = Number(seasonId.slice(0, 4));
    if (y !== y1 && y !== y1 + 1) report.add("Sezóny – podezřelá data", `${seasonId}: datum „${s}“ neodpovídá sezóně`);
    return { date: full };
  }
  const m = /(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?/.exec(s);
  if (!m) return { date: null };
  const mo = Number(m[2]);
  const date = parseCzDate(`${m[1]}.${m[2]}.${seasonYear(seasonId, mo)}`);
  return { date, inferredYear: !!date };
}

/** "5 : 0 kont." → { score:[5,0], note:"kont." }. */
export function parseScore(cell) {
  const s = (cell || "").replace(/\s+/g, " ").trim();
  if (!s) return { score: null, note: null };
  const m = SCORE.exec(s);
  if (m) return { score: [Number(m[1]), Number(m[2])], note: scoreNote(m[3]) };
  return { score: null, note: scoreNote(s) };
}

export function scoreNote(rest) {
  const r = (rest || "").trim().replace(/^[(]|[)]$/g, "").trim();
  if (!r) return null;
  const n = norm(r);
  if (/^(pp|p\.p\.?|v pp|po prodl.*|prodl.*)$/.test(n)) return "pp";
  if (/^(sn|s\.n\.?|n|po naj.*|naj.*|sam.*naj.*|tr\.? str\.?|ts)$/.test(n)) return "sn";
  if (/kont/.test(n)) return "kont.";
  if (/odloz/.test(n)) return "odloženo";
  if (/zrus/.test(n)) return "zrušeno";
  if (/nehral|neodehr/.test(n)) return "neodehráno";
  return r;
}

const isScoreLike = (s) => SCORE.test((s || "").trim()) && !TIME_ONLY.test((s || "").trim());
const isTimeLike = (s) => TIME_ONLY.test((s || "").trim());
const teamLike = (s) => {
  const t = (s || "").trim();
  return t && /\p{L}{2,}/u.test(t) && !DATE_RE.test(t) && !DAY_RE.test(t) && !/^(volno|odloženo|kont.*|zrušeno)$/i.test(t) && !/^:$/.test(t);
};

function mapScheduleHeader(header) {
  const h = header.map((c) => norm(c));
  const idx = (re) => h.findIndex((c) => re.test(c));
  const tyms = h.map((c, i) => (c === "tym" ? i : -1)).filter((i) => i >= 0);
  const kdo = idx(/kdo.*s kym/);
  let home = idx(/^domaci/);
  let away = idx(/^hoste/);
  if (home < 0 && tyms.length >= 2) [home, away] = tyms;
  if (home < 0 && kdo >= 0) {
    home = kdo;
    away = -2; // resolved per row: next team-like cell
  }
  const per = [];
  h.forEach((c, i) => {
    if (/^treti/.test(c)) {
      per.push(i);
      // "třetiny" spans three columns; only the first carries the header text.
      for (let k = i + 1; k < h.length && !h[k]; k++) per.push(k);
    }
  });
  return {
    round: idx(/^(kolo|c\.? ?utk\.?|cislo utkani|utk\.? c\.?|zapas c\.?)$/),
    date: idx(/^(datum|termin|den a cas|datum a cas)/),
    time: idx(/^(cas|ca:s|zacatek|cas zacatku|hod.*|od)$/),
    home,
    away,
    venue: idx(/^(misto|stadion|zimni stadion|zs|hriste|led)$/),
    result: idx(/^(vysledek|vysl\.?|skore|score|vysledek utkani|vysledky)$/),
    periods: per,
    day: idx(/^den$/),
  };
}

/** Pick the column that holds scores when the header does not say. */
function guessResultCol(rows, exclude) {
  let best = -1;
  let bestN = 0;
  const width = Math.max(...rows.map((r) => r.cells.length));
  for (let c = 0; c < width; c++) {
    if (exclude.includes(c)) continue;
    const n = rows.filter((r) => isScoreLike(r.cells[c])).length;
    if (n >= bestN && n > 0) {
      best = c;
      bestN = n;
    }
  }
  return best;
}

/**
 * Parse a schedule table into ArchiveMatch[].
 * ctx: { seasonId, sourceUrl, onlyOurs }.
 */
export function parseSchedule(t, ctx) {
  const matches = [];
  const issues = [];
  const rows = t.body;
  let H = t.header ? mapScheduleHeader(t.header) : null;
  if (H && H.result < 0) H.result = guessResultCol(rows, [H.home, H.away, H.date, H.time].filter((x) => x >= 0));
  let round = null;
  let groupNote = null;
  let pendingScore = null;
  let groupDate = null;
  for (let ri = 0; ri < rows.length; ri++) {
    const r = rows[ri];
    // "v o l n o" → "volno"
    const cells = r.cells.map((c) => c.trim().replace(/^(\p{L}\s){3,}\p{L}$/u, (m) => m.replace(/\s/g, "")));
    // 2012/13 A: the round row carries the result ("1.kolo | 3 | | 6"), the teams follow below.
    {
      const ne = cells.filter(Boolean);
      if (ne.length >= 1 && /^\d+\s*\.\s*kolo$/i.test(ne[0]) && ne.slice(1).every((c) => /^\d{1,2}$/.test(c) || DATE_RE.test(c) || /^\d{1,2}\.\s*-\s*\d/.test(c))) {
        const nums = ne.slice(1).filter((c) => /^\d{1,2}$/.test(c)).map(Number);
        round = ne[0].replace(/\s*\.\s*kolo/i, ". kolo");
        groupNote = ne.slice(1).find((c) => /\d{1,2}\.\s*-\s*\d/.test(c)) || null;
        pendingScore = nums.length === 2 ? { score: nums, raw: ne.slice(1).join(" : ") } : null;
        continue;
      }
    }
    const nonEmpty = cells.filter(Boolean);
    if (!nonEmpty.length) continue;
    // Group rows: "1. kolo 28.10. - 30.10.2011", "1. kolo – víkend 28.-29.10. 2006 ¦ 2 : 6".
    const groupish = nonEmpty.length === 1 || (nonEmpty.length === 2 && ROUND_RE.test(nonEmpty[0]) && !teamPair(nonEmpty[0]));
    if (groupish && !(nonEmpty.length === 1 && teamPair(nonEmpty[0]))) {
      const g = nonEmpty[0];
      // A group row with one full date ("10.12.2011 HOŘOVICE") dates the matches below it.
      const gd = /\d{1,2}\.\s*\d{1,2}\.\s*\d{4}/.test(g) && !/\d\.?\s*[-–]\s*\d/.test(g) ? parseCzDate(g) : null;
      if (gd) groupDate = gd;
      if (ROUND_RE.test(g)) {
        const m = /(\d+|\b[IVX]+)\s*\.\s*(kolo|turnaj)/i.exec(g);
        const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
        const num = m ? (/^\d+$/.test(m[1]) ? m[1] : ROMAN[m[1].toUpperCase()] || m[1]) : null;
        round = m ? `${num}. ${m[2].toLowerCase()}` : g.replace(/\s+/g, " ");
        if (!gd) groupDate = null;
        const rest = g.replace(/^.*?(kolo|turnaj)\s*[–-]?\s*/i, "").trim();
        groupNote = rest && rest !== g ? rest : null;
      }
      continue;
    }
    // Score continuation row (2014/15 A: the result sits on the row below the teams).
    const prev = matches[matches.length - 1];
    if (prev && prev.score === null && !prev._closed && nonEmpty.every((c) => /^\d{1,2}$|^:$|^(kontumace|kont\.?|pp|sn|odloženo)$/i.test(c))) {
      const nums = nonEmpty.filter((c) => /^\d{1,2}$/.test(c)).map(Number);
      if (nums.length === 2) prev.score = [nums[0], nums[1]];
      const note = nonEmpty.find((c) => /[a-z]/i.test(c));
      if (note) prev.scoreNote = scoreNote(note);
      prev.rawResult = nonEmpty.join(" ").replace(/\s+:\s+/, " : ");
      prev._closed = true;
      continue;
    }
    if (prev) prev._closed = true;
    if (nonEmpty.every((c) => /^\d{1,2}$|^:$/.test(c))) continue; // empty score row

    let home = null;
    let away = null;
    let date = null;
    let time = null;
    let venue = null;
    let resultCell = "";
    let resultLink = null;
    let dateCell = "";
    let periods = null;
    let rowRound = round;
    let rowMatchNo = null;
    const pair = cells.map((c) => teamPair(c)).find(Boolean);
    if (H && H.home >= 0 && !pair) {
      home = cells[H.home];
      if (H.away === -2) {
        // "kdo - s kým" spans several columns: home, "-", away
        away = cells.slice(H.home + 1).find((c, k) => teamLike(c) && H.home + 1 + k !== H.result && H.home + 1 + k !== H.venue) || "";
      } else away = cells[H.away];
      dateCell = H.date >= 0 ? cells[H.date] : "";
      time = parseTime(H.time >= 0 ? cells[H.time] : "") ?? timeFromDateCell(dateCell);
      if (H.time >= 0 && /\d{1,2}[:.]\d{2}/.test(cells[H.time] || "") === false && cells[H.time]) {
        // time column sometimes holds the date and vice versa (2010/11 B: "ČAS ¦ DATUM")
      }
      venue = H.venue >= 0 ? cells[H.venue] || null : null;
      resultCell = H.result >= 0 ? cells[H.result] || "" : "";
      resultLink = H.result >= 0 ? r.links[H.result] : null;
      if (H.round >= 0 && cells[H.round]) {
        const isMatchNo = /utk|^c\.?\s*u/.test(norm(t.header[H.round]));
        if (isMatchNo) rowRound = ctx.tournamentLabel || round;
        else rowRound = /^\d+\.?$/.test(cells[H.round]) ? `${cells[H.round].replace(/\.$/, "")}. kolo` : cells[H.round].replace(/^(\d+)\s*\.\s*kolo$/i, "$1. kolo");
        if (isMatchNo) rowMatchNo = cells[H.round].replace(/\.$/, "");
      }
      if (H.periods.length) periods = H.periods.map((i) => parseScore(cells[i]).score).filter(Boolean);
    } else {
      // Header-less row: find teams, date, time, venue and score by shape.
      let idxs = cells.map((c, i) => i);
      if (pair) {
        [home, away] = pair;
      } else {
        if (cells.some((c) => /^volno$/i.test(c))) {
          issues.push(`volné kolo vynecháno: ${nonEmpty.join(" | ")}`);
          continue;
        }
        const teamIdx = idxs.filter((i) => teamLike(cells[i]) && !/^(zs|zimní stadion)\b/i.test(cells[i]));
        if (teamIdx.length < 2) {
          issues.push(`řádek nerozpoznán: ${nonEmpty.join(" | ")}`);
          continue;
        }
        home = cells[teamIdx[0]];
        away = cells[teamIdx[1]];
        const venueIdx = teamIdx.slice(2).find((i) => i > teamIdx[1]);
        if (venueIdx !== undefined) venue = cells[venueIdx];
      }
      const di = idxs.find((i) => DATE_RE.test(cells[i]) && !isScoreLike(cells[i]));
      dateCell = di !== undefined ? cells[di] : "";
      const ti = idxs.find((i) => isTimeLike(cells[i]));
      time = ti !== undefined ? parseTime(cells[ti]) : timeFromDateCell(dateCell);
      const si = [...idxs].reverse().find((i) => isScoreLike(cells[i]) || /^(volno|odloženo|kont)/i.test(cells[i]));
      resultCell = si !== undefined ? cells[si] : "";
      resultLink = si !== undefined ? r.links[si] : null;
      if (!venue) {
        const vi = idxs.find((i) => /^(zs|zimní stadion)\b/i.test(cells[i]));
        if (vi !== undefined) venue = cells[vi];
      }
    }
    if (!home && !away) continue;
    if (/^volno$/i.test((away || "").trim()) || /^volno$/i.test((home || "").trim()) || /^volno$/i.test(resultCell.trim())) {
      issues.push(`volné kolo vynecháno: ${nonEmpty.join(" | ")}`);
      continue;
    }
    if (/^\d+\.\s*turnaj/i.test(home || "") || /^\d+\.\s*turnaj/i.test(away || "")) {
      issues.push(`turnajový den (ne zápas) → extraTables: ${nonEmpty.join(" | ")}`);
      continue;
    }
    if (/^(domácí|hosté|tým)$/i.test((home || "").trim())) continue; // repeated header row
    if (!teamLike(home) || !teamLike(away)) {
      issues.push(`řádek bez týmů: ${nonEmpty.join(" | ")}`);
      continue;
    }
    const { date: d, inferredYear, range } = cellDate(dateCell, ctx.seasonId);
    date = d || ctx.defaultDate || (range ? null : groupDate) || null;
    if (inferredYear) ctx.inferredYears = (ctx.inferredYears || 0) + 1;
    let { score, note } = parseScore(resultCell);
    // "14.8" in the result column, confirmed by the linked report URL ("…--14-8.html"): a typo for 14:8.
    const dotted = /^(\d{1,2})\.(\d{1,2})$/.exec((resultCell || "").trim());
    if (!score && dotted && resultLink?.href && new RegExp(`-${dotted[1]}-${dotted[2]}\\.html$`).test(resultLink.href)) {
      score = [Number(dotted[1]), Number(dotted[2])];
      note = null;
      ctx.dottedScores = [...(ctx.dottedScores || []), resultCell];
    }
    if (!score && pendingScore) {
      score = pendingScore.score;
      resultCell = pendingScore.raw;
    }
    pendingScore = null;
    const m = {
      round: rowRound,
      date,
      time,
      home: normalizeTeam(home),
      away: normalizeTeam(away),
      score,
      scoreNote: note,
      venue: venue ? venue.replace(/\s+/g, " ").trim() : null,
      rawResult: resultCell,
    };
    // Club derby (A vs B in the same league): both sides are ours, keep the team letters.
    if (isOurTeam(home) && isOurTeam(away)) {
      const sh = ourTeamSuffix(home);
      const sa = ourTeamSuffix(away);
      if (sh && sa && sh !== sa) {
        m.home = `HC Lány ${sh}`;
        m.away = `HC Lány ${sa}`;
        ctx.derbies = (ctx.derbies || 0) + 1;
      }
    }
    if (rowMatchNo) m.note = `utkání č. ${rowMatchNo}`;
    if (range) m.note = range;
    else if (groupNote && !date) m.note = groupNote;
    if (periods && periods.length) m.periods = periods;
    if (resultLink && resultLink.href && /\/clanky\//.test(resultLink.href)) m._reportUrl = resultLink.href;
    if (home !== m.home && !isOurTeam(home) && home.toUpperCase() === home) ctx.caps?.add(`${home} → ${m.home}`);
    if (away !== m.away && !isOurTeam(away) && away.toUpperCase() === away) ctx.caps?.add(`${away} → ${m.away}`);
    matches.push(m);
  }
  for (const m of matches) delete m._closed;
  return { matches, issues };
}

/** "18.2.2012 od 16:45 hod." → "16:45" (colon only, so "2.12." is not read as a time). */
function timeFromDateCell(cell) {
  const rest = (cell || "").replace(/^\s*\d{1,2}\.\s*\d{1,2}\.\s*(\d{2,4})?/, "");
  return /\d{1,2}:\d{2}/.test(rest) ? parseTime(rest) : null;
}

/** "CNES Braškov – HC Lány" in one cell → [home, away]. */
function teamPair(cell) {
  const m = /^(.{2,40}?)\s+[–—-]\s+(.{2,40})$/.exec((cell || "").trim());
  if (!m) return null;
  if (DATE_RE.test(cell) || /kolo|turnaj/i.test(cell)) return null;
  if (!isOurTeam(m[1]) && !isOurTeam(m[2])) return null;
  return [m[1].trim(), m[2].trim()];
}

// ---------------------------------------------------------------- standings

const num = (s) => {
  const t = (s || "").replace(/\s+/g, "").replace(/\.$/, "").replace(",", ".");
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};

export function parseStandings(t, ctx) {
  const header = t.header || [];
  const h = header.map((c) => norm(c));
  const idx = (re) => h.findIndex((c) => re.test(c));
  let team = idx(/^(muzstvo|druzstvo|tym|klub|nazev)$/);
  const rank = idx(/^(poradi|por\.?|#|misto)$/);
  const gp = idx(/^(pocet.*|poc\.?\s*utk.*|poc\.?\s*zap.*|zapasy?|utk.*|z|zap\.?|utkani|odehrane.*|gp)$/);
  const w = idx(/^(vyhr[ya]?|v|vyhry)$/);
  const d = idx(/^(remiz[ya]?|r|remizy)$/);
  const l = idx(/^(prohr[ya]?|p|porazk[ya]?|prohry)$/);
  const otw = idx(/^(vyhry v pp.*|vpp|v pp|vsn|vyhr.*(pp|sn|prodl))/);
  const otl = idx(/^(prohry v pp.*|ppp|p pp|psn|prohr.*(pp|sn|prodl))/);
  const sc = idx(/^(skore|score|branky|skore\b.*)$/);
  const pts = idx(/^(body|bod|b)$/);
  if (team < 0) team = 0;
  const rows = [];
  for (const r of t.body) {
    const c = r.cells;
    if (!c.some(Boolean)) continue;
    let teamCell = c[team] || "";
    let rk = rank >= 0 ? num(c[rank]) : null;
    // "1.Hořovice" or "1. HC Důl" in the team cell.
    const m = /^(\d{1,2})\s*\.\s*(.+)$/.exec(teamCell);
    if (m && !/^\d+\.\s*\d/.test(teamCell)) {
      rk = Number(m[1]);
      teamCell = m[2];
    }
    // A rank column without header ("1." in col 0, team in col 1).
    if (rank < 0 && team === 0 && /^\d{1,2}\.?$/.test(teamCell) && c[1]) {
      rk = num(c[0]);
      teamCell = c[1];
    }
    if (!teamLike(teamCell)) continue;
    const score = sc >= 0 ? /(\d+)\s*:+\s*(\d+)/.exec(c[sc] || "") : null;
    const raw = {};
    header.forEach((hd, i) => {
      raw[hd || (i === 0 ? "#" : `col${i + 1}`)] = c[i] ?? "";
    });
    const row = {
      rank: rk,
      team: normalizeTeam(teamCell),
      gp: gp >= 0 ? num(c[gp]) : null,
      w: w >= 0 ? num(c[w]) : null,
      d: d >= 0 ? num(c[d]) : null,
      l: l >= 0 ? num(c[l]) : null,
      gf: score ? Number(score[1]) : null,
      ga: score ? Number(score[2]) : null,
      pts: pts >= 0 ? num(c[pts]) : null,
      raw,
    };
    if (otw >= 0) row.otw = num(c[otw]);
    if (otl >= 0) row.otl = num(c[otl]);
    rows.push(row);
  }
  // Fill ranks by order when the table has none.
  if (rows.length && rows.every((r) => r.rank === null)) {
    const sorted = rows.every((r, i) => i === 0 || r.pts === null || rows[i - 1].pts === null || rows[i - 1].pts >= r.pts);
    if (sorted) rows.forEach((r, i) => (r.rank = i + 1));
  }
  return rows;
}

// ---------------------------------------------------------------- players

function nameHint(header) {
  const h = (header || []).map((c) => norm(c)).join(" ");
  if (/jmeno a prijmeni/.test(h)) return "given-first";
  if (/prijmeni/.test(h)) return "surname-first";
  return "surname-first"; // the old site writes "Příjmení Jméno" almost everywhere
}

function playerName(raw, hint, ctx) {
  const res = normalizePlayer(raw, hint);
  if (res.ambiguous) ctx.ambiguousNames?.add(`${raw} → ${res.name}`);
  return res.name;
}

// Rows that are sentences, not players (e.g. a recruitment note inside a roster table).
const isSentence = (s) => s.split(/\s+/).length > 4 || /[.:!?]\s+\p{L}|tel\.|\d{3}\s?\d{3}\s?\d{3}/u.test(s);
const SKIP_NAME = /^(celkem|součet|suma|trenér|trener|vedoucí|asistent|kapitán|brankáři?|obránci|útočníci|hráči|tým|mužstvo|soupiska.*|kanadské bodování.*|jméno|příjmení.*|hc lány.*|sezóna.*|\d+)$/i;
const POS = { g: "Brankář", b: "Brankář", brankar: "Brankář", brankář: "Brankář", o: "Obránce", obrance: "Obránce", obránce: "Obránce", u: "Útočník", útočník: "Útočník", utocnik: "Útočník", útok: "Útočník", obrana: "Obránce" };
export const position = (s) => {
  const k = (s || "").trim().toLowerCase().replace(/\.$/, "");
  if (!k) return null;
  return POS[k] || POS[norm(k)] || s.trim();
};

export function parseScoring(t, ctx) {
  const header = t.header || [];
  const h = header.map((c) => norm(c));
  const idx = (re) => h.findIndex((c) => re.test(c));
  let name = idx(/jmeno|prijmeni|hrac/);
  const rank = idx(/^(poradi|por\.?|#|c\.?)$/);
  const number = idx(/^(cislo|c\. ?dresu|dres)$/);
  const pos = idx(/^(post|pozice|poz\.?)$/);
  const gp = idx(/^(zapas.*|utk.*|ukt.*|ucast|z|zap\.?|pocet zapasu|pocet utkani|gp)$/);
  const g = idx(/^(goly|gol|branky|g|celkem)$/);
  const a = idx(/^(asist.*|nahravky|a|as\.?)$/);
  const pts = idx(/^(body|b|kb|bod)$/);
  const pim = idx(/^(tresty|trest|vylouceni|tm|pim|trestne minuty)$/);
  if (name < 0) {
    // First column that holds letters in most rows.
    const width = Math.max(...t.body.map((r) => r.cells.length));
    for (let c = 0; c < width && name < 0; c++) if (t.body.filter((r) => /\p{L}{3,}/u.test(r.cells[c] || "")).length > t.body.length / 2) name = c;
  }
  const hint = nameHint(header);
  const out = [];
  for (const r of t.body) {
    const c = r.cells;
    const nm = (c[name] || "").trim();
    if (!nm || SKIP_NAME.test(nm) || !/\p{L}{2,}/u.test(nm) || isSentence(nm)) continue;
    const vals = [gp, g, a, pts, pim].map((i) => (i >= 0 ? num(c[i]) : null));
    const anyNum = vals.some((v) => v !== null);
    // Empty cells next to filled ones mean 0 on the old site.
    const z = (i, v) => (i >= 0 ? (v !== null ? v : anyNum && !(c[i] || "").trim() ? 0 : null) : null);
    let rk = rank >= 0 ? num(c[rank]) : null;
    const goalieMark = /[([]\s*(G|B)\s*[)\]]/i.test(nm);
    out.push({
      rank: rk,
      name: playerName(nm, hint, ctx),
      nameRaw: nm,
      number: number >= 0 ? (c[number] || "").trim() || null : null,
      position: pos >= 0 ? position(c[pos]) : goalieMark ? "Brankář" : null,
      gp: z(gp, vals[0]),
      g: z(g, vals[1]),
      a: z(a, vals[2]),
      pts: z(pts, vals[3]),
      pim: z(pim, vals[4]),
    });
  }
  // Rank = order of the table when sorted by points.
  if (out.length && out.every((x) => x.rank === null) && out.every((x, i) => i === 0 || x.pts === null || out[i - 1].pts === null || out[i - 1].pts >= x.pts)) {
    // The table is sorted by points: rank by position, ties share the rank.
    let lastPts = null;
    let lastRank = 0;
    out.forEach((x, i) => {
      if (x.pts === null) return;
      if (x.pts !== lastPts) lastRank = i + 1;
      x.rank = lastRank;
      lastPts = x.pts;
    });
  }
  return out;
}

export function parseGoalies(t, ctx) {
  const header = t.header || [];
  const h = header.map((c) => norm(c));
  const idx = (re) => h.findIndex((c) => re.test(c));
  let name = idx(/jmeno|prijmeni|brankar|hrac/);
  if (name < 0) name = 0;
  const gp = idx(/^(zapas.*|utk.*|z|zap\.?|gp)$/);
  const ga = idx(/obdrzen|^ga$|^og$|inkas/);
  const gaa = idx(/prumer|^gaa$|^o\/z$/);
  const so = idx(/nul|ciste konto|^so$/);
  const out = [];
  for (const r of t.body) {
    const c = r.cells;
    const nm = (c[name] || "").trim();
    if (!nm || SKIP_NAME.test(nm)) continue;
    const raw = {};
    header.forEach((hd, i) => (raw[hd || `col${i + 1}`] = c[i] ?? ""));
    out.push({
      name: playerName(nm, nameHint(header), ctx),
      nameRaw: nm,
      gp: gp >= 0 ? num(c[gp]) : null,
      ga: ga >= 0 ? num(c[ga]) : null,
      gaa: gaa >= 0 ? num(c[gaa]) : null,
      so: so >= 0 ? num(c[so]) : null,
      raw,
    });
  }
  return out;
}

export function parseRoster(t, ctx) {
  const header = t.header || [];
  const h = header.map((c) => norm(c));
  const idx = (re) => h.findIndex((c) => re.test(c));
  let name = idx(/jmeno|prijmeni|hrac/);
  const number = idx(/^(cislo.*|c\.?|c\. ?dresu|dres|#|c\.d\.)$/);
  const pos = idx(/^(post|pozice|poz\.?)$/);
  const stick = idx(/drzeni hole|^hul$/);
  const birth = idx(/narozen/);
  if (birth >= 0) ctx.birthDropped?.add(ctx.sourceUrl);
  const out = [];
  // Header-less one-column lists ("BRUNER JAN"): the header row is a player too.
  const body = t.header && name < 0 && header.filter(Boolean).length <= 2 ? [{ cells: header }, ...t.body] : t.body;
  const hint = nameHint(header);
  for (const r of body) {
    const c = r.cells;
    // Lists with several names per row (multi-column rosters without header).
    const cols = name >= 0 ? [name] : c.map((_, i) => i).filter((i) => i !== number && i !== pos && i !== stick && i !== birth);
    for (const ci of cols) {
      let nm = (c[ci] || "").trim();
      if (!nm || SKIP_NAME.test(nm) || !/\p{L}{3,}/u.test(nm) || /narozen|soupiska|sezóna|hráčů/i.test(nm)) continue;
      if (isSentence(nm)) {
        ctx.droppedRows?.add(nm.slice(0, 60) + "…");
        continue;
      }
      if (DATE_RE.test(nm) || /^(útočník|obránce|brankář|G|L|P|ANO|NE)$/i.test(nm)) continue;
      // Number prefix "12 Novák Jan"
      let numVal = number >= 0 ? (c[number] || "").trim() : null;
      const pm = /^(\d{1,2})\s+(.+)$/.exec(nm);
      if (pm) {
        numVal = numVal || pm[1];
        nm = pm[2];
      }
      const line = {
        name: playerName(nm, hint, ctx),
        nameRaw: nm,
        number: numVal && numVal !== "-" ? numVal : null,
        position: pos >= 0 ? position(c[pos]) : null,
      };
      if (stick >= 0 && c[stick]) line.stick = c[stick].trim();
      out.push(line);
    }
  }
  return out;
}

export function parseTrainings(t, ctx) {
  const header = t.header || [];
  const h = header.map((c) => norm(c));
  const idx = (re) => h.findIndex((c) => re.test(c));
  const date = idx(/^(datum|termin|den)/);
  const time = idx(/^(cas|od|zacatek|hod.*)/);
  const place = idx(/^(misto|stadion|zs|zimni stadion)/);
  const out = [];
  for (const r of t.body) {
    const c = r.cells;
    if (!c.some(Boolean)) continue;
    const used = new Set([date, time, place]);
    const rest = c.filter((x, i) => x && !used.has(i)).join(" · ");
    const dc = date >= 0 ? c[date] : c.find((x) => DATE_RE.test(x)) || "";
    out.push({
      date: cellDate(dc, ctx.seasonId).date,
      time: parseTime(time >= 0 ? c[time] : c.find((x) => isTimeLike(x)) || ""),
      place: place >= 0 ? c[place] || null : null,
      note: rest || null,
    });
  }
  return out.filter((x) => x.date || x.time || x.place || x.note);
}

/** Table kept verbatim (RawTable), with birth-date columns removed (privacy). */
export function rawTable(t, title, ctx) {
  let columns = t.header ? [...t.header] : [];
  let rows = t.body.map((r) => [...r.cells]);
  const drop = columns.map((c, i) => (/narozen/i.test(c) ? i : -1)).filter((i) => i >= 0);
  // Also drop columns whose values look like birth dates in roster-like tables.
  if (drop.length) {
    ctx.birthDropped?.add(ctx.sourceUrl);
    columns = columns.filter((_, i) => !drop.includes(i));
    rows = rows.map((r) => r.filter((_, i) => !drop.includes(i)));
  }
  return { title: title || t.title || "", columns, rows: rows.filter((r) => r.some(Boolean)) };
}
