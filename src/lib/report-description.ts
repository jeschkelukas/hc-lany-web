// Meta description of a match report whose perex only repeats the scoreline ("HC Lány - Team
// Kladno 2 : 7"): competition, date, score and the Lány scorers (or the periods) from the linked
// game, e.g. "BNB Cup 2. liga, 12. 1. 2010: HC Lány – Team Kladno 2:7. Branky: Novák 2×, Svoboda."
// Pure: news.ts / archive.ts gather the facts, this module only words them.
import type { Locale } from "../i18n/routes";

/** "HC Lány - Team Kladno 2 : 7", "Lány x Rynholec 4:4 (sn)": home, away, score, the rest. */
export const SCORE_TITLE = /^(.+?)\s+(?:-|–|x|vs\.?)\s+(.+?)\s+(\d+)\s*:\s*(\d+)(.*)$/i;

/** Plain text of a short Markdown snippet (no emphasis marks, single spaces). */
export const plainText = (s: string) => s.replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim();

/**
 * True when a perex says nothing beyond the title: empty, the title itself, or just a scoreline
 * (on English pages also a short "Team 2:7 …" line, as the translated reports write it).
 */
export const repeatsTitle = (excerpt: string | null | undefined, title: string, locale: Locale): boolean => {
  if (!excerpt) return true;
  const ex = plainText(excerpt);
  return ex.replace(/\s/g, "") === plainText(title).replace(/\s/g, "") || SCORE_TITLE.test(ex)
    || (locale === "en" && /^.+ \d+\s*:\s*\d+/.test(ex) && excerpt.length < 70);
};

/** "Novák 2×, Svoboda": each scorer once, in order of the first goal. */
export const scorerTally = (scorers: string[]): string[] => {
  const tally = new Map<string, number>();
  for (const s of scorers) tally.set(s, (tally.get(s) ?? 0) + 1);
  return [...tally].map(([name, k]) => (k > 1 ? `${name} ${k}×` : name));
};

export interface ReportFacts {
  /** Display name of the competition (competitionName), null when unknown. */
  competition: string | null;
  /** ISO date of the game, null when unknown. */
  date: string | null;
  home: string;
  away: string;
  /** home:away */
  score: [number, number];
  /** "kont." / "pp" / "sn" (already in the page language), when the score needs it. */
  scoreNote?: string | null;
  /** Lány goal scorers, one entry per goal. */
  scorers: string[];
  /** home:away per period. */
  periods: [number, number][] | null;
}

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2010-01-12" → "12. 1. 2010" / "12 Jan 2010". */
const dateText = (iso: string, locale: Locale): string => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number) as [number, number, number];
  return locale === "en" ? `${d} ${MONTHS_EN[m - 1]} ${y}` : `${d}. ${m}. ${y}`;
};

/** As many items as fit into `room` characters, the rest cut off with an ellipsis. */
const fitList = (items: string[], room: number): string => {
  const all = items.join(", ");
  if (all.length <= room) return all;
  let out = "";
  for (const item of items) {
    const next = out ? `${out}, ${item}` : item;
    if (next.length + 2 > room) break; // ", …" / "…" must still fit
    out = next;
  }
  return out ? `${out}, …` : "";
};

/**
 * The description, at most `max` characters, cut between names (never inside one). Returns null when
 * the facts add nothing to the scoreline (no competition, date, scorers or periods).
 */
export const reportDescription = (f: ReportFacts, locale: Locale, max = 160): string | null => {
  const context = [f.competition, f.date ? dateText(f.date, locale) : null].filter(Boolean).join(", ");
  const scoreline = `${f.home} – ${f.away} ${f.score[0]}:${f.score[1]}${f.scoreNote ? ` ${f.scoreNote}` : ""}`.replace(/\.?$/, ".");
  const head = context ? `${context}: ${scoreline}` : scoreline;
  const scorers = scorerTally(f.scorers);
  const [label, items] = scorers.length
    ? [locale === "en" ? "Goals" : "Branky", scorers]
    : f.periods?.length ? [locale === "en" ? "Periods" : "Třetiny", f.periods.map((p) => `${p[0]}:${p[1]}`)] : [null, []];
  if (!context && !label) return null;
  if (!label) return head.length <= max ? head : null;
  const prefix = `${head} ${label}: `;
  const list = fitList(items, max - prefix.length - 1);
  if (!list) return head.length <= max ? head : null;
  return `${prefix}${list}${/[….]$/.test(list) ? "" : "."}`;
};
