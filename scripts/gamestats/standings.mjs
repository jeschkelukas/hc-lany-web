import { GAMESTATS, cellsOf, decode, rowsOf, stripTags } from "./util.mjs";

export const STANDINGS_SOURCE = GAMESTATS;

// The overview page holds one card per league; the first table in each card is its standings.
// Columns are looked up by header text, falling back to the historic order
// (#, Tým, Z, V, VP, R, PP, P, Skóre, B).
export const parseStandings = (html, team) => {
  const cards = html.split('<div class="card mb-4">').slice(1);
  for (const card of cards) {
    const leagueMatch = card.match(/<span class="fw-semibold">([^<]*)<\/span>/);
    const table = card.split("</table>")[0];
    if (!table.includes("Skóre")) continue;
    const head = [...(table.match(/<thead>([\s\S]*?)<\/thead>/)?.[1] ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => stripTags(m[1]));
    const at = (label, fallback) => (head.indexOf(label) >= 0 ? head.indexOf(label) : fallback);
    const col = { gp: at("Z", 2), w: at("V", 3), otw: at("VP", 4), d: at("R", 5), otl: at("PP", 6), l: at("P", 7), score: at("Skóre", 8), pts: at("B", 9) };
    const teams = rowsOf(table).flatMap((row) => {
      const c = cellsOf(row);
      if (c.length < 10) return [];
      const num = (i) => Number.parseInt(stripTags(c[i]), 10) || 0;
      const logo = c[1].match(/<img src="([^"]+)"/);
      return [{
        logoUrl: logo ? new URL(decode(logo[1]), GAMESTATS).href : null,
        rank: stripTags(c[0]).replace(/\.$/, ""),
        name: stripTags(c[1]),
        gp: num(col.gp), w: num(col.w), otw: num(col.otw), d: num(col.d), otl: num(col.otl), l: num(col.l),
        score: stripTags(c[col.score]),
        pts: num(col.pts),
      }];
    });
    if (teams.some((t) => t.name === team)) {
      return { league: leagueMatch ? decode(leagueMatch[1]).trim() : "", teams };
    }
  }
  return null;
};
