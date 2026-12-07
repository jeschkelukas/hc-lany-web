// @ts-check
import { GAMESTATS, TEAM, cellsOf, decode, errorMessage, inBatches, rowsOf, stripTags, toKey } from "./util.mjs";

/**
 * One row of a player's season table.
 * @typedef {object} PlayerSeason
 * @property {string} season "2026/27"
 * @property {string} competition
 * @property {string} team
 * @property {number | null} number
 * @property {number} gp
 * @property {number} g
 * @property {number} a
 * @property {number} pts
 * @property {number} pim
 */

/**
 * One row of a player's per-game overview.
 * @typedef {{ kickoff: string, opponent: string, g: number, a: number, pts: number, pim: number }} PlayerMatch
 */

/**
 * A parsed player page; the season line is the newest HC Lány row of the season table.
 * @typedef {object} PlayerPage
 * @property {string | null} photoUrl
 * @property {number | null} number
 * @property {string | null} position
 * @property {number} gp
 * @property {number} g
 * @property {number} a
 * @property {number} pts
 * @property {number} pim
 * @property {PlayerSeason[]} seasons
 * @property {PlayerMatch[]} matches
 */

/** @typedef {{ name: string, g: number, a: number, pts: number }} MatchScorer */
/** @typedef {{ kickoff: string, g: number, a: number, pts: number }} ScorerMatch */

// Public GameStats player pages (no login): photo, jersey number, position, the season table
// (games, goals, assists, points, penalty minutes) and the per-game overview ("Přehled zápasů").
// They are the only public source of games played and photos for players without a point.

// Season table: one row per season, competition and team. Columns are looked up by header
// (since 2026-12 it starts with Sezóna, Soutěž, Tým, # before Z G A B TM; reading cells by position
// once turned "2026/27" into 2026 games).
/** @param {string} html @returns {PlayerSeason[]} */
const parseSeasons = (html) => {
  const table = html.split("Sezónní statistiky")[1]?.split("</table>")[0] ?? "";
  const head = [...(table.match(/<thead>([\s\S]*?)<\/thead>/)?.[1] ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)]
    .map((m) => stripTags(m[1] ?? "").trim());
  /** @param {string} label */
  const col = (label) => head.indexOf(label);
  if (col("Z") < 0) throw new Error("player page: season table without a Z column");
  const rows = [...(table.split("<tbody>")[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map(([, row = ""]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => stripTags(m[1] ?? "").trim()));
  /** @param {string[]} r @param {string} label */
  const cell = (r, label) => (col(label) >= 0 ? r[col(label)] ?? "" : "");
  /** @param {string[]} r @param {string} label */
  const num = (r, label) => Number.parseInt(cell(r, label), 10) || 0;
  return rows.map((r) => ({
    season: cell(r, "Sezóna"), competition: cell(r, "Soutěž"), team: cell(r, "Tým") || TEAM,
    number: num(r, "#") || null, gp: num(r, "Z"), g: num(r, "G"), a: num(r, "A"), pts: num(r, "B"), pim: num(r, "TM"),
  }));
};

// Per-game rows: date, opponent ("@" away / "vs" home), result, G, A, B, TM.
/** @param {string} html @returns {PlayerMatch[]} */
export const parsePlayerMatches = (html) => {
  const section = html.split("Přehled zápasů")[1]?.split("</table>")[0] ?? "";
  return rowsOf(section).flatMap((row) => {
    const c = cellsOf(row);
    if (c.length < 6) return [];
    const kickoff = toKey(stripTags(c[0] ?? ""));
    if (!kickoff) return [];
    /** @param {number} i */
    const num = (i) => Number.parseInt(stripTags(c[i] ?? ""), 10) || 0;
    return [{ kickoff, opponent: stripTags(c[1] ?? "").replace(/^(@|vs)\s*/, ""), g: num(3), a: num(4), pts: num(5), pim: num(6) }];
  });
};

/** @param {string} html @returns {PlayerPage} */
export const parsePlayerPage = (html) => {
  const photo = html.match(/<img src="(\/uploads\/players\/[^"]+)"/);
  const badge = html.match(/<span class="badge[^"]*">#(\d+)<\/span>/);
  const position = html.match(/<h1[^>]*>[^<]*<\/h1>\s*<p class="mb-0 text-secondary">([^<·]+)/);
  const seasons = parseSeasons(html);
  // The newest season's HC Lány row is the current line.
  const ours = seasons.filter((s) => s.team === TEAM).sort((x, y) => y.season.localeCompare(x.season))[0]
    ?? { number: null, gp: 0, g: 0, a: 0, pts: 0, pim: 0 };
  return {
    photoUrl: photo ? new URL(decode(photo[1] ?? ""), GAMESTATS).href : null,
    number: ours.number ?? (badge ? Number(badge[1]) : null),
    position: position ? decode(position[1] ?? "").trim() : null,
    gp: ours.gp, g: ours.g, a: ours.a, pts: ours.pts, pim: ours.pim,
    seasons,
    matches: parsePlayerMatches(html),
  };
};

// Fetches the pages a few at a time; a failed page leaves that player out (the caller then keeps
// the archived values for them).
/**
 * @param {{ name: string, url: string }[]} players
 * @returns {Promise<Map<string, PlayerPage>>}
 */
export const fetchPlayerPages = async (players) => {
  /** @type {Map<string, PlayerPage>} */
  const pages = new Map();
  await inBatches(players, 4, async (p) => {
    try {
      const res = await fetch(p.url);
      if (!res.ok) throw new Error(String(res.status));
      pages.set(p.name, parsePlayerPage(await res.text()));
    } catch (error) {
      console.warn(`Player page for ${p.name} failed (${errorMessage(error)})`);
    }
  });
  return pages;
};

// Map of kick-off -> HC Lány scorers in that match, best first (from the per-game rows).
/**
 * @param {{ name: string, matches: ScorerMatch[] }[]} playerMatches
 * @returns {Map<string, MatchScorer[]>}
 */
export const scorersByMatch = (playerMatches) => {
  /** @type {Map<string, MatchScorer[]>} */
  const byKickoff = new Map();
  for (const { name, matches } of playerMatches) {
    for (const m of matches) {
      if (m.pts === 0) continue;
      byKickoff.set(m.kickoff, [...(byKickoff.get(m.kickoff) ?? []), { name, g: m.g, a: m.a, pts: m.pts }]);
    }
  }
  for (const list of byKickoff.values()) list.sort((x, y) => y.pts - x.pts || y.g - x.g || x.name.localeCompare(y.name, "cs"));
  return byKickoff;
};

// Rebuilds per-player match rows from the archived snapshot (kick-off -> scorers).
/**
 * @param {Record<string, MatchScorer[]> | null | undefined} matchScorers
 * @param {Iterable<string>} names
 * @returns {{ name: string, matches: ScorerMatch[] }[]}
 */
export const playerMatchesFromArchive = (matchScorers, names) => {
  /** @type {Map<string, ScorerMatch[]>} */
  const byName = new Map([...names].map((n) => [n, []]));
  for (const [kickoff, list] of Object.entries(matchScorers ?? {})) {
    for (const s of list) byName.get(s.name)?.push({ kickoff, g: s.g, a: s.a, pts: s.pts });
  }
  return [...byName].map(([name, matches]) => ({ name, matches }));
};
