// @ts-check
import { GAMESTATS, cellsOf, decode, parseScore, rowsOf, stripTags, toKey } from "./util.mjs";

/** @import { Score } from "./util.mjs" */

/**
 * One HC Lány game on the schedule page.
 * @typedef {object} ScheduleMatch
 * @property {string | null} kickoff "YYYY-MM-DD HH:MM", Prague time; null while the date is open
 * @property {string} home
 * @property {string} away
 * @property {Score | null} score running score while live, the result once played
 * @property {boolean} live
 * @property {string} note period of a live game ("1. třetina") or another note from the last column
 * @property {string | null} url public match page
 */

/** @typedef {{ league: string, matches: ScheduleMatch[] }} Schedule */

/**
 * Any game of the league (all teams), for the teams' recent form.
 * @typedef {{ kickoff: string | null, home: string, away: string, score: Score | null }} LeagueMatch
 */

export const SCHEDULE_SOURCE = `${GAMESTATS}/schedule`;

// A link in the date/score cell leads to the public match page.
/** @param {string | undefined} cell @returns {string | null} */
const linkIn = (cell) => {
  const m = cell?.match(/href="([^"]+)"/);
  if (!m?.[1]) return null;
  const url = new URL(decode(m[1]), GAMESTATS);
  return url.protocol === "https:" ? url.href : null;
};

// A game in progress carries a LIVE badge and the current period ("1. třetina") in the last column.
/** @param {string | undefined} cell */
const isLive = (cell) => /badge-live/.test(cell ?? "");

// Every match of the league HC Lány plays in (all teams), used for the teams' recent form.
/** @param {string} html @param {string} team @returns {LeagueMatch[]} */
export const parseLeagueMatches = (html, team) => {
  for (const section of html.split(/<section\b[^>]*>/).slice(1)) {
    const table = section.split("</table>")[0] ?? "";
    const matches = rowsOf(table).flatMap((row) => {
      const c = cellsOf(row);
      const [date = "", home = "", score = "", away = "", last] = c;
      if (c.length < 4) return [];
      // A game in progress (LIVE badge) has a running score, not a result yet.
      const live = isLive(last);
      return [{ kickoff: toKey(stripTags(date)), home: stripTags(home), away: stripTags(away), score: live ? null : parseScore(stripTags(score)) }];
    });
    if (matches.some((m) => m.home === team || m.away === team)) return matches;
  }
  return [];
};

// The schedule page has one section per league, each with a single table of all its matches.
/** @param {string} html @param {string} team @returns {Schedule | null} */
export const parseSchedule = (html, team) => {
  const sections = html.split(/<section\b[^>]*>/).slice(1);
  for (const section of sections) {
    const leagueMatch = section.match(/<p class="text-secondary mb-3">([^<]*)<\/p>/);
    const table = section.split("</table>")[0] ?? "";
    /** @type {ScheduleMatch[]} */
    const matches = rowsOf(table).flatMap((row) => {
      const c = cellsOf(row);
      const [date = "", homeCell = "", score = "", awayCell = "", last] = c;
      if (c.length < 4) return [];
      const home = stripTags(homeCell);
      const away = stripTags(awayCell);
      if (home !== team && away !== team) return [];
      return [{
        kickoff: toKey(stripTags(date)),
        home,
        away,
        score: parseScore(stripTags(score)),
        live: isLive(last),
        note: last ? stripTags(last).replace(/^LIVE\s*/, "") : "",
        url: linkIn(score) ?? linkIn(date) ?? linkIn(last),
      }];
    });
    if (matches.length > 0) {
      return { league: leagueMatch ? (decode(leagueMatch[1] ?? "").split(" · ")[0] ?? "").trim() : "", matches };
    }
  }
  return null;
};
