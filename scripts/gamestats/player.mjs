import { GAMESTATS, TEAM, cellsOf, decode, inBatches, rowsOf, stripTags, toKey } from "./util.mjs";

// Public GameStats player pages (no login): photo, jersey number, position, the season table
// (games, goals, assists, points, penalty minutes) and the per-game overview ("Přehled zápasů").
// They are the only public source of games played and photos for players without a point.

// Season table: one row per season, competition and team. Columns are looked up by header
// (since 2026-12 it starts with Sezóna, Soutěž, Tým, # before Z G A B TM; reading cells by position
// once turned "2026/27" into 2026 games).
const parseSeasons = (html) => {
  const table = html.split("Sezónní statistiky")[1]?.split("</table>")[0] ?? "";
  const head = [...(table.match(/<thead>([\s\S]*?)<\/thead>/)?.[1] ?? "").matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)]
    .map((m) => stripTags(m[1]).trim());
  const col = (label) => head.indexOf(label);
  if (col("Z") < 0) throw new Error("player page: season table without a Z column");
  const rows = [...(table.split("<tbody>")[1] ?? "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)]
    .map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => stripTags(m[1]).trim()));
  const cell = (r, label) => (col(label) >= 0 ? r[col(label)] ?? "" : "");
  const num = (r, label) => Number.parseInt(cell(r, label), 10) || 0;
  return rows.map((r) => ({
    season: cell(r, "Sezóna"), competition: cell(r, "Soutěž"), team: cell(r, "Tým") || TEAM,
    number: num(r, "#") || null, gp: num(r, "Z"), g: num(r, "G"), a: num(r, "A"), pts: num(r, "B"), pim: num(r, "TM"),
  }));
};

// Per-game rows: date, opponent ("@" away / "vs" home), result, G, A, B, TM.
export const parsePlayerMatches = (html) => {
  const section = html.split("Přehled zápasů")[1]?.split("</table>")[0] ?? "";
  return rowsOf(section).flatMap((row) => {
    const c = cellsOf(row);
    if (c.length < 6) return [];
    const kickoff = toKey(stripTags(c[0]));
    if (!kickoff) return [];
    const num = (i) => Number.parseInt(stripTags(c[i]), 10) || 0;
    return [{ kickoff, opponent: stripTags(c[1]).replace(/^(@|vs)\s*/, ""), g: num(3), a: num(4), pts: num(5), pim: num(6) }];
  });
};

export const parsePlayerPage = (html) => {
  const photo = html.match(/<img src="(\/uploads\/players\/[^"]+)"/);
  const badge = html.match(/<span class="badge[^"]*">#(\d+)<\/span>/);
  const position = html.match(/<h1[^>]*>[^<]*<\/h1>\s*<p class="mb-0 text-secondary">([^<·]+)/);
  const seasons = parseSeasons(html);
  // The newest season's HC Lány row is the current line.
  const ours = seasons.filter((s) => s.team === TEAM).sort((x, y) => y.season.localeCompare(x.season))[0]
    ?? { number: null, gp: 0, g: 0, a: 0, pts: 0, pim: 0 };
  return {
    photoUrl: photo ? new URL(decode(photo[1]), GAMESTATS).href : null,
    number: ours.number ?? (badge ? Number(badge[1]) : null),
    position: position ? decode(position[1]).trim() : null,
    gp: ours.gp, g: ours.g, a: ours.a, pts: ours.pts, pim: ours.pim,
    seasons,
    matches: parsePlayerMatches(html),
  };
};

// Fetches the pages a few at a time; a failed page leaves that player out (the caller then keeps
// the archived values for them).
export const fetchPlayerPages = async (players) => {
  const pages = new Map();
  await inBatches(players, 4, async (p) => {
    try {
      const res = await fetch(p.url);
      if (!res.ok) throw new Error(String(res.status));
      pages.set(p.name, parsePlayerPage(await res.text()));
    } catch (error) {
      console.warn(`Player page for ${p.name} failed (${error.message})`);
    }
  });
  return pages;
};

// Map of kick-off -> HC Lány scorers in that match, best first (from the per-game rows).
export const scorersByMatch = (playerMatches) => {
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
export const playerMatchesFromArchive = (matchScorers, names) => {
  const byName = new Map([...names].map((n) => [n, []]));
  for (const [kickoff, list] of Object.entries(matchScorers ?? {})) {
    for (const s of list) byName.get(s.name)?.push({ kickoff, g: s.g, a: s.a, pts: s.pts });
  }
  return [...byName].map(([name, matches]) => ({ name, matches }));
};
