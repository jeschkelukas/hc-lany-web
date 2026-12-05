import { GAMESTATS, cellsOf, decode, rowsOf, stripTags } from "./util.mjs";

export const SOURCE = `${GAMESTATS}/stats`;
// HC Lány on GameStats (GameStats has no public team page; the roster lives in data/manual/roster.json).
export const TEAM_ID = "1a15d2bb2b08bc10a5e78";
export const playerUrl = (id) => `${GAMESTATS}/players/${id}`;
export const GOALIE = "Brankář";

// The stats page has one section per league; "Kanadské bodování" is the league-wide scoring table.
// Only HC Lány rows are kept. Columns: rank, player, team, Z, G, A, B, …
export const parseTeamScoring = (html, team) => {
  const sections = html.split(/<section\b[^>]*>/).slice(1);
  for (const section of sections) {
    const leagueMatch = section.match(/<p class="text-secondary mb-3">([^<]*)<\/p>/);
    const league = leagueMatch ? decode(leagueMatch[1]).split(" · ")[0].trim() : "";
    const canadian = section.split("Kanadské bodování")[1]?.split("</table>")[0] ?? "";
    const head = [...(canadian.match(/<thead>([\s\S]*?)<\/thead>/)?.[1] ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => stripTags(m[1]));
    const at = (label, fallback) => (head.indexOf(label) >= 0 ? head.indexOf(label) : fallback);
    const col = { gp: at("Z", 3), g: at("G", 4), a: at("A", 5), pts: at("B", 6) };
    const players = rowsOf(canadian).flatMap((row) => {
      const cells = cellsOf(row);
      if (cells.length < 7) return [];
      const link = cells[1].match(/href="([^"]+)"[^>]*>([^<]+)<\/a>/);
      const teamName = cells[2].match(/<span class="text-secondary">([^<]+)<\/span>/);
      if (!link || !teamName || decode(teamName[1]).trim() !== team) return [];
      const num = (i) => Number.parseInt(stripTags(cells[i]), 10) || 0;
      const photo = cells[1].match(/<img\b[^>]*\ssrc="([^"]+)"/);
      return [{
        name: decode(link[2]).trim(),
        photoUrl: photo ? new URL(decode(photo[1]), SOURCE).href : null,
        url: new URL(link[1], SOURCE).href,
        id: link[1].match(/\/players\/([0-9a-f]+)/)?.[1] ?? null,
        leagueRank: stripTags(cells[0]).replace(/\.$/, ""),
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
