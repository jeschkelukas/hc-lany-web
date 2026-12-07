// @ts-check
import { GAMESTATS, cellsOf, decode, rowsOf, stripTags } from "./util.mjs";

/**
 * One row of the league standings.
 * @typedef {object} StandingsTeam
 * @property {string | null} logoUrl
 * @property {string} rank
 * @property {string} name
 * @property {number} gp
 * @property {number} w
 * @property {number} otw
 * @property {number} d
 * @property {number} otl
 * @property {number} l
 * @property {string} score goals "45:30"
 * @property {number} pts
 */

/** @typedef {{ league: string, teams: StandingsTeam[] }} Standings */

export const STANDINGS_SOURCE = GAMESTATS;

// The overview page holds one card per league; the first table in each card is its standings.
// Columns are looked up by header text, falling back to the historic order
// (#, Tým, Z, V, VP, R, PP, P, Skóre, Body); points are headed "Body" (older pages: "B").
/** @param {string} html @param {string} team @returns {Standings | null} */
export const parseStandings = (html, team) => {
  const cards = html.split('<div class="card mb-4">').slice(1);
  for (const card of cards) {
    const leagueMatch = card.match(/<span class="fw-semibold">([^<]*)<\/span>/);
    const table = card.split("</table>")[0] ?? "";
    if (!table.includes("Skóre")) continue;
    const head = [...(table.match(/<thead>([\s\S]*?)<\/thead>/)?.[1] ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => stripTags(m[1] ?? ""));
    /** @param {string[]} labels @param {number} fallback */
    const at = (labels, fallback) => {
      const i = head.findIndex((h) => labels.includes(h));
      return i >= 0 ? i : fallback;
    };
    const col = {
      gp: at(["Z"], 2), w: at(["V"], 3), otw: at(["VP"], 4), d: at(["R"], 5), otl: at(["PP"], 6), l: at(["P"], 7), score: at(["Skóre"], 8),
      pts: at(["Body", "B"], 9),
    };
    /** @type {StandingsTeam[]} */
    const teams = rowsOf(table).flatMap((row) => {
      const c = cellsOf(row);
      const [rank = "", name = ""] = c;
      if (c.length < 10) return [];
      /** @param {number} i */
      const num = (i) => Number.parseInt(stripTags(c[i] ?? ""), 10) || 0;
      const logo = name.match(/<img src="([^"]+)"/);
      return [{
        logoUrl: logo ? new URL(decode(logo[1] ?? ""), GAMESTATS).href : null,
        rank: stripTags(rank).replace(/\.$/, ""),
        name: stripTags(name),
        gp: num(col.gp), w: num(col.w), otw: num(col.otw), d: num(col.d), otl: num(col.otl), l: num(col.l),
        score: stripTags(c[col.score] ?? ""),
        pts: num(col.pts),
      }];
    });
    if (teams.some((t) => t.name === team)) {
      return { league: leagueMatch ? decode(leagueMatch[1] ?? "").trim() : "", teams };
    }
  }
  return null;
};
