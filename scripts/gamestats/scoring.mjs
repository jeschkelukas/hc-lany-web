// @ts-check
import { GAMESTATS, cellsOf, decode, rowsOf, stripTags } from "./util.mjs";

/**
 * An HC Lány line of the league-wide scoring table.
 * @typedef {object} ScoringPlayer
 * @property {string} name "Surname First"
 * @property {string | null} photoUrl
 * @property {string} url public player page
 * @property {string | null} id GameStats player id
 * @property {string} leagueRank
 * @property {number} gp
 * @property {number} g
 * @property {number} a
 * @property {number} pts
 */

/** @typedef {{ league: string, players: ScoringPlayer[] }} Scoring */

export const SOURCE = `${GAMESTATS}/stats`;
// HC Lány on GameStats (GameStats has no public team page; the roster lives in data/manual/roster.json).
export const TEAM_ID = "1a15d2bb2b08bc10a5e78";
/** @param {string} id */
export const playerUrl = (id) => `${GAMESTATS}/players/${id}`;
export const GOALIE = "Brankář";

// The stats page has one section per league; "Kanadské bodování" is the league-wide scoring table.
// Only HC Lány rows are kept. Columns: rank, player, team, Z, G, A, B, …
/** @param {string} html @param {string} team @returns {Scoring | null} */
export const parseTeamScoring = (html, team) => {
  const sections = html.split(/<section\b[^>]*>/).slice(1);
  for (const section of sections) {
    const leagueMatch = section.match(/<p class="text-secondary mb-3">([^<]*)<\/p>/);
    const league = leagueMatch ? (decode(leagueMatch[1] ?? "").split(" · ")[0] ?? "").trim() : "";
    const canadian = section.split("Kanadské bodování")[1]?.split("</table>")[0] ?? "";
    const head = [...(canadian.match(/<thead>([\s\S]*?)<\/thead>/)?.[1] ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => stripTags(m[1] ?? ""));
    /** @param {string} label @param {number} fallback */
    const at = (label, fallback) => (head.indexOf(label) >= 0 ? head.indexOf(label) : fallback);
    const col = { gp: at("Z", 3), g: at("G", 4), a: at("A", 5), pts: at("B", 6) };
    /** @type {ScoringPlayer[]} */
    const players = rowsOf(canadian).flatMap((row) => {
      const cells = cellsOf(row);
      const [rank = "", player = "", teamCell = ""] = cells;
      if (cells.length < 7) return [];
      const link = player.match(/href="([^"]+)"[^>]*>([^<]+)<\/a>/);
      const teamName = teamCell.match(/<span class="text-secondary">([^<]+)<\/span>/);
      if (!link || !teamName || decode(teamName[1] ?? "").trim() !== team) return [];
      const [, href = "", label = ""] = link;
      /** @param {number} i */
      const num = (i) => Number.parseInt(stripTags(cells[i] ?? ""), 10) || 0;
      const photo = player.match(/<img\b[^>]*\ssrc="([^"]+)"/);
      return [{
        name: decode(label).trim(),
        photoUrl: photo ? new URL(decode(photo[1] ?? ""), SOURCE).href : null,
        url: new URL(href, SOURCE).href,
        id: href.match(/\/players\/([0-9a-f]+)/)?.[1] ?? null,
        leagueRank: stripTags(rank).replace(/\.$/, ""),
        gp: num(col.gp),
        g: num(col.g),
        a: num(col.a),
        pts: num(col.pts),
      }];
    });
    if (players.length > 0) return { league, players };
  }
  return null;
};
