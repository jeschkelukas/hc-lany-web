import { GAMESTATS, cellsOf, decode, parseScore, rowsOf, stripTags, toKey } from "./util.mjs";

export const SCHEDULE_SOURCE = `${GAMESTATS}/schedule`;

// A link in the date/score cell leads to the public match page.
const linkIn = (cell) => {
  const m = cell?.match(/href="([^"]+)"/);
  if (!m) return null;
  const url = new URL(decode(m[1]), GAMESTATS);
  return url.protocol === "https:" ? url.href : null;
};

// A game in progress carries a LIVE badge and the current period ("1. třetina") in the last column.
const isLive = (cell) => /badge-live/.test(cell ?? "");

// Every match of the league HC Lány plays in (all teams), used for the teams' recent form.
export const parseLeagueMatches = (html, team) => {
  for (const section of html.split(/<section\b[^>]*>/).slice(1)) {
    const table = section.split("</table>")[0];
    const matches = rowsOf(table).flatMap((row) => {
      const c = cellsOf(row);
      if (c.length < 4) return [];
      // A game in progress (LIVE badge) has a running score, not a result yet.
      const live = isLive(c[4]);
      return [{ kickoff: toKey(stripTags(c[0])), home: stripTags(c[1]), away: stripTags(c[3]), score: live ? null : parseScore(stripTags(c[2])) }];
    });
    if (matches.some((m) => m.home === team || m.away === team)) return matches;
  }
  return [];
};

// The schedule page has one section per league, each with a single table of all its matches.
export const parseSchedule = (html, team) => {
  const sections = html.split(/<section\b[^>]*>/).slice(1);
  for (const section of sections) {
    const leagueMatch = section.match(/<p class="text-secondary mb-3">([^<]*)<\/p>/);
    const table = section.split("</table>")[0];
    const matches = rowsOf(table).flatMap((row) => {
      const c = cellsOf(row);
      if (c.length < 4) return [];
      const home = stripTags(c[1]);
      const away = stripTags(c[3]);
      if (home !== team && away !== team) return [];
      return [{
        kickoff: toKey(stripTags(c[0])),
        home,
        away,
        score: parseScore(stripTags(c[2])),
        live: isLive(c[4]),
        note: c[4] ? stripTags(c[4]).replace(/^LIVE\s*/, "") : "",
        url: linkIn(c[2]) ?? linkIn(c[0]) ?? linkIn(c[4]),
      }];
    });
    if (matches.length > 0) {
      return { league: leagueMatch ? decode(leagueMatch[1]).split(" · ")[0].trim() : "", matches };
    }
  }
  return null;
};
