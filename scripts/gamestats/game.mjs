import { GAMESTATS, decode, stripTags } from "./util.mjs";

// Public GameStats match page (/i/bnb-cup/matches/<id>, linked from the schedule): official period
// scores, the timeline ("Průběh") and both line-ups with per-game stats ("Sestavy a statistiky").
// Both tabs are in the HTML; switching them is only client-side. GameStats publishes goals only
// (no penalty events, penalty minutes are empty), so penalties stay hand-entered (extras.js).

const CONCURRENCY = 4;

const text = (html) => stripTags(html).replace(/\s+/g, " ").trim();
const playerLinks = (html) => [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
  .map(([, href, label]) => ({ id: href.match(/\/players\/([0-9a-f]+)/)?.[1] ?? null, name: text(label) }));

// Period index by heading: "1. třetina" -> 0 … "3. třetina" -> 2, overtime ("Prodloužení") -> 3.
export const PERIOD_NAMES = ["1. třetina", "2. třetina", "3. třetina", "Prodloužení", "Nájezdy"];
const periodIndex = (label) => {
  const n = label.match(/^(\d+)\./);
  if (n) return Number(n[1]) - 1;
  if (/prodlou/i.test(label)) return 3;
  if (/nájezd/i.test(label)) return 4;
  return null;
};

// Period scores as home:away pairs, overtime ("PP") included when played.
const parsePeriods = (html) => {
  const table = html.match(/<table class="mc-periods[\s\S]*?<\/table>/)?.[0];
  if (!table) return null;
  const body = table.split("<tbody>")[1] ?? "";
  const rows = [...body.matchAll(/<tr>\s*<th[^>]*>[\s\S]*?<\/th>([\s\S]*?)<\/tr>/g)]
    .map(([, cells]) => [...cells.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => Number.parseInt(text(c[1]), 10) || 0));
  if (rows.length !== 2 || rows[0].length < 3 || rows[0].length !== rows[1].length) return null;
  return rows[0].map((home, i) => [home, rows[1][i]]);
};

// Timeline events in the shape the detail renders: { time, team, side, period, type, score,
// scorer, assists }. Names are "Surname First" as everywhere on GameStats.
const parseEvents = (html) => {
  const tab = html.split('id="tab-timeline"')[1]?.split('id="tab-lineups"')[0] ?? "";
  let period = null;
  return tab.split(/(?=<div class="tl-(?:period|row)">)/).flatMap((chunk) => {
    const heading = chunk.match(/^<div class="tl-period">([^<]*)</);
    if (heading) {
      period = periodIndex(text(heading[1]));
      return [];
    }
    if (!chunk.startsWith('<div class="tl-row">')) return [];
    const side = chunk.match(/tl-cell tl-(home|away)">\s*<div class="ev">/)?.[1];
    if (!side) return [];
    const kind = chunk.match(/class="ev-ico" title="([^"]*)"/)?.[1] ?? "";
    const goal = /gól/i.test(kind);
    const score = chunk.match(/class="ev-score">\s*(\d+)\s*:\s*(\d+)/);
    const scorer = chunk.match(/<strong>([\s\S]*?)<\/strong>/)?.[1];
    const assists = chunk.match(/<div class="small text-secondary">([\s\S]*?)<\/div>/)?.[1];
    return [{
      time: text(chunk.match(/class="tl-time">([^<]*)</)?.[1] ?? ""),
      team: text(chunk.match(/class="tl-team">([^<]*)</)?.[1] ?? ""),
      side,
      period,
      type: goal ? "goal" : decode(kind),
      score: score ? [Number(score[1]), Number(score[2])] : null,
      scorer: scorer ? text(scorer) : null,
      assists: assists ? playerLinks(assists).map((p) => p.name) : [],
    }];
  });
};

// Both line-ups (home first): players with jersey number, position, id and per-game G/A/PIM.
const parseLineups = (html) => {
  const tab = html.split('id="tab-lineups"')[1] ?? "";
  return tab.split('<div class="col-12 col-lg-6">').slice(1).map((col) => {
    const team = text(col.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? "");
    let position = "";
    const players = [...col.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].flatMap(([, row]) => {
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
      if (cells.length === 1) {
        position = text(cells[0]);
        return [];
      }
      if (cells.length < 5) return [];
      const [link] = playerLinks(cells[1]);
      if (!link?.name) return [];
      const num = (i) => Number.parseInt(text(cells[i]), 10) || 0;
      return [{ number: text(cells[0]), name: link.name, id: link.id, position, g: num(2), a: num(3), pim: num(4) }];
    });
    return { team, players };
  }).filter((l) => l.team);
};

export const parseGame = (html) => ({
  periods: parsePeriods(html),
  events: parseEvents(html),
  lineups: parseLineups(html),
});

// Reads the given games' pages a few at a time: Map kickoff -> parsed game. A failed page is
// left out (the build keeps that game's previous data).
export const fetchGames = async (matches) => {
  const games = new Map();
  for (let i = 0; i < matches.length; i += CONCURRENCY) {
    await Promise.all(matches.slice(i, i + CONCURRENCY).map(async (m) => {
      try {
        const url = new URL(m.url, GAMESTATS);
        if (url.origin !== new URL(GAMESTATS).origin) throw new Error("not a GameStats link");
        const res = await fetch(url);
        if (!res.ok) throw new Error(String(res.status));
        games.set(m.kickoff, { url: url.href, ...parseGame(await res.text()) });
      } catch (error) {
        console.warn(`game page ${m.kickoff} ${m.home} – ${m.away} failed (${error.message})`);
      }
    }));
  }
  return games;
};
