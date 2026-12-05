// Match report parser for old articles: title "HC Lány - Soupeř 7 : 7" and lines
// "Branky: Ungrman (Jeschke), …", "Třetiny: 3:1, 3:2, 1:4", "Vyloučení: 3:0".
// Output follows MatchReport in src/lib/schema.ts (values Lány-first).
import { isOurTeam, normalizeTeam } from "./names.mjs";

const LABEL = /^(branky(?:\s+hc\s+l[aá]ny(?:\s*[ab])?)?|branky\s+soupeře|góly|třetiny|tretiny|vyloučení|vylouceni|tresty|sestava|hc\s+l[aá]ny(?:\s*[„"]?[ab]"?)?|brankář|brankáři|střely|diváci|rozhodčí|hvězda\s+zápasu|nejlepší\s+hráč|[a-záčďéěíňóřšťúůýž .\/-]{2,40})\s*:/i;
const KNOWN = /^(branky|góly|třetiny|tretiny|vyloučení|vylouceni|tresty|sestava|hc\s+l[aá]ny|střely|diváci|rozhodčí|brankář)/i;

/** Parse "HC Lány - HC Gladiators 7 : 7" (or opponent first). */
export function parseTitle(title) {
  const t = title.replace(/[ \s]+/g, " ").trim();
  const m = /^(.*?)\s+(?:-|–|—|x|vs\.?)\s+(.*?)\s*[,(]?\s*(\d{1,2})\s*:\s*(\d{1,2})\s*(\(?\s*(?:pp|sn|p\.?\s*p\.?|po\s+nájezdech|nájezdy|kont\.?|kontumačně|sam\.?\s*nájezdy)\s*\)?)?\s*\)?\s*$/i.exec(t);
  if (!m) return null;
  const [, left, right, x, y, note] = m;
  const leftOurs = isOurTeam(left);
  const rightOurs = isOurTeam(right);
  if (leftOurs === rightOurs) return null;
  return {
    lanyHome: leftOurs,
    opponentRaw: (leftOurs ? right : left).trim(),
    opponent: normalizeTeam((leftOurs ? right : left).trim()),
    titleScore: [Number(x), Number(y)],
    score: leftOurs ? [Number(x), Number(y)] : [Number(y), Number(x)],
    note: note ? note.replace(/[()]/g, "").trim() : null,
  };
}

/** Split "Melen (Bratrů, Švácha), Kuna (Melen), Kuna" into goals. */
export function parseGoals(s) {
  const goals = [];
  const src = s.replace(/\s+/g, " ").replace(/[.;,\s]+$/, "").trim();
  let i = 0;
  let cur = "";
  let depth = 0;
  const items = [];
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if ((ch === "," || ch === ";") && depth === 0) {
      items.push(cur);
      cur = "";
    } else if (ch === ")" && depth === 0 && /^\s+\p{Lu}/u.test(src.slice(i + 1))) {
      // Missing comma between two goals: "Šťastný (Prokop S.) Taraba (Jirkovský R.)".
      items.push(cur + ch);
      cur = "";
    } else cur += ch;
  }
  items.push(cur);
  for (let raw of items) {
    raw = raw.trim();
    if (!raw || /^[-–—]+$/.test(raw) || /^(žádné|nikdo|0)$/i.test(raw)) continue;
    const m = /^(.*?)\s*(?:\((.*)\)?)?\s*$/.exec(raw);
    let scorer = (m[1] || "").trim();
    let assists = (m[2] || "")
      .replace(/\)$/, "")
      .split(/,|\s+a\s+/)
      .map((a) => a.trim())
      .filter((a) => a && !/^(bez asistence|sám|sam|-|–)$/i.test(a));
    // Time stamps like "12:34 Novák" or "Novák 12:34" are dropped from the name.
    scorer = scorer.replace(/^\d{1,2}[:.]\d{2}\.?\s*/, "").replace(/\s+\d{1,2}[:.]\d{2}\.?$/, "").replace(/^\d+\.\s*/, "");
    if (!scorer || /^[\/\-–—]+$/.test(scorer)) continue;
    // "4x Šafránek P." / "Karas 2" / "Novák 2x": several goals by one player (order and assists unknown).
    const mult = /^(\d{1,2})\s*[x×]\s*(.+)$/i.exec(scorer) || /^(.+?)\s+(\d{1,2})\s*[x×]?$/i.exec(scorer);
    if (mult) {
      const n = Number(/^\d/.test(mult[1]) ? mult[1] : mult[2]);
      const who = (/^\d/.test(mult[1]) ? mult[2] : mult[1]).trim();
      for (let k = 0; k < n; k++) goals.push({ scorer: who, assists: k === 0 ? assists : [] });
      continue;
    }
    goals.push({ scorer, assists });
  }
  return goals;
}

const pairs = (s) => [...s.matchAll(/(\d{1,2})\s*:\s*(\d{1,2})/g)].map((m) => [Number(m[1]), Number(m[2])]);

/**
 * Parse report lines out of an article's plain text (one paragraph/line per entry).
 * Returns MatchReport or null when the article is not a report.
 */
export function parseReport({ title, lines, contextYear = null }) {
  const t = parseTitle(title);
  // Some reports have the score line only in the body, e.g. first line "HC Lány B - HC Triss Kladno 4:0".
  let head = t;
  if (!head) {
    // Articles covering several matches (tournaments) are not single match reports.
    const heads = lines.map((l) => parseTitle(l)).filter(Boolean);
    if (heads.length !== 1) return null;
    for (const l of lines.slice(0, 4)) {
      head = parseTitle(l);
      if (head) break;
    }
  }
  if (!head) return null;

  // Join continuation lines to their label: a line without a label following "Branky:" belongs to it.
  const entries = [];
  for (const line of lines) {
    const l = line.replace(/[ \s]+/g, " ").trim();
    if (!l) continue;
    const m = LABEL.exec(l);
    if (m && KNOWN.test(m[1].trim())) entries.push({ label: m[1].trim().toLowerCase(), value: l.slice(m[0].length).trim(), raw: l });
    else if (entries.length && /^branky|^góly/.test(entries[entries.length - 1].label) && !entries[entries.length - 1].closed && /^[\p{Lu}][\p{L}.]+.*\(|^[\p{Lu}][\p{L}]+\.?\s*(\([^)]*\))?\s*,?$/u.test(l) && l.length < 200) {
      const e = entries[entries.length - 1];
      e.value += (e.value.trim().endsWith(",") ? " " : ", ") + l;
      e.raw += " " + l;
    } else if (entries.length) entries[entries.length - 1].closed = true;
  }
  const get = (re) => entries.filter((e) => re.test(e.label));
  const raw = [];
  let goals = [];
  const goalEntries = get(/^(branky|góly)(?!\s+soupeře)/);
  for (const e of goalEntries) {
    goals.push(...parseGoals(e.value));
    raw.push(e.raw);
  }
  let periods = null;
  const per = get(/^t[řr]etiny/)[0];
  if (per) {
    raw.push(per.raw);
    const p = pairs(per.value);
    if (p.length >= 2) periods = p;
  }
  let penalties = null;
  const pen = get(/^(vylou[čc]en[íi]|tresty)/)[0];
  if (pen) {
    raw.push(pen.raw);
    const p = pairs(pen.value);
    if (p.length) penalties = p[0];
  }
  const lineupEntry = get(/^(sestava|hc\s+l[aá]ny)/)[0];
  let lineup;
  if (lineupEntry) {
    raw.push(lineupEntry.raw);
    lineup = lineupEntry.value
      .split(/[,;–—]|\s-\s/)
      .map((x) => x.replace(/(\p{L}{2,})\.$/u, "$1").replace(/\s+/g, " ").trim())
      .filter((x) => x && x.length < 40);
  }
  if (!goalEntries.length && !per && !pen) return null;

  // Orientation: the club usually writes periods in the title's order (home first).
  let periodsOrientation = "title";
  if (periods) {
    const sum = periods.reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]);
    const ts = t ? t.titleScore : head.titleScore;
    if (sum[0] === ts[0] && sum[1] === ts[1]) periodsOrientation = "title";
    else if (sum[0] === ts[1] && sum[1] === ts[0]) periodsOrientation = "swapped";
    else periodsOrientation = "mismatch";
  }
  const toLany = (p) => (head.lanyHome ? p : [p[1], p[0]]);
  let lanyPeriods = null;
  if (periods) {
    lanyPeriods = periodsOrientation === "swapped" ? periods.map((p) => (head.lanyHome ? [p[1], p[0]] : p)) : periods.map(toLany);
  }
  const report = {
    matchDate: findMatchDate(lines, contextYear),
    opponent: head.opponent,
    score: head.score,
    periods: lanyPeriods,
    penalties: penalties ? toLany(penalties) : null,
    goals,
    raw,
  };
  if (lineup && lineup.length) report.lineup = lineup;
  return { report, head, periodsOrientation, goalsCount: goals.length };
}

const MONTHS = { ledna: 1, února: 2, března: 3, dubna: 4, května: 5, června: 6, července: 7, srpna: 8, září: 9, října: 10, listopadu: 11, prosince: 12 };

/** Match date if the article states it explicitly ("hráno 12. 1. 2023", "v sobotu 9. 1. 2027"). */
export function findMatchDate(lines, contextYear) {
  for (const l of lines.slice(0, 12)) {
    const m = /(?:^|\b)(?:datum|hráno|odehráno|utkání|zápas)?[^\d]{0,30}?(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}|\d{2})\b/i.exec(l);
    if (m && /datum|hrá|odehr|utkání|zápas|sobot|nedě|pond|úter|stře|čtvr|pát/i.test(l)) {
      let y = Number(m[3]);
      if (y < 100) y += 2000;
      const d = Number(m[1]);
      const mo = Number(m[2]);
      if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    const w = /(\d{1,2})\.\s*(ledna|února|března|dubna|května|června|července|srpna|září|října|listopadu|prosince)\s*(\d{4})/i.exec(l);
    if (w) return `${w[3]}-${String(MONTHS[w[2].toLowerCase()]).padStart(2, "0")}-${String(w[1]).padStart(2, "0")}`;
  }
  return null;
}
