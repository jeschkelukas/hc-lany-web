// @ts-check
// The GameStats parsers on saved, trimmed pages (see __fixtures__/index.mjs).
import { describe, expect, it, vi } from "vitest";
import { fixture, scheduleWithLive } from "./__fixtures__/index.mjs";
import { SCHEDULE_SOURCE, parseLeagueMatches, parseSchedule } from "./schedule.mjs";
import { fnv1a, leanSchedule, pragueDay, scheduleHash } from "./lean.mjs";
import { parseStandings } from "./standings.mjs";
import { GOALIE, TEAM_ID, parseTeamScoring, playerUrl } from "./scoring.mjs";
import { PERIOD_NAMES, fetchGames, parseGame } from "./game.mjs";
import { fetchPlayerPages, parsePlayerMatches, parsePlayerPage, playerMatchesFromArchive, scorersByMatch } from "./player.mjs";
import { TEAM, matchSlug } from "./util.mjs";

const RYNHOLEC = "https://mini.gamestats.cz/i/bnb-cup/matches/1a18cf2aeec5ccec8bb8f";

describe("parseSchedule", () => {
  const schedule = parseSchedule(fixture("schedule"), TEAM);

  it("finds our league and only our games", () => {
    expect(SCHEDULE_SOURCE).toBe("https://mini.gamestats.cz/i/bnb-cup/schedule");
    expect(schedule?.league).toBe("2. liga 2026/27");
    expect(schedule?.matches).toHaveLength(16);
    expect(schedule?.matches.every((m) => m.home === TEAM || m.away === TEAM)).toBe(true);
  });

  it("reads played games with score and match page", () => {
    expect(schedule?.matches[4]).toEqual({
      kickoff: "2026-12-04 21:50", home: "Rynholec", away: "HC Lány", score: [3, 13], live: false, note: "", url: RYNHOLEC,
    });
    expect(schedule?.matches.filter((m) => m.score)).toHaveLength(5);
  });

  it("reads open games without score or link", () => {
    expect(schedule?.matches[5]).toEqual({
      kickoff: "2026-12-18 20:15", home: "HC Lány", away: "Nové Strašecí", score: null, live: false, note: "", url: null,
    });
  });

  it("recognises a game in progress and its period", () => {
    const live = parseSchedule(scheduleWithLive("04. 12. 2026 21:50"), TEAM)?.matches[4];
    expect(live).toMatchObject({ live: true, note: "2. třetina", score: [3, 13] });
  });

  it("returns null when the team is not on the page", () => {
    expect(parseSchedule(fixture("schedule"), "HC Neexistuje")).toBeNull();
    expect(parseSchedule("<html></html>", TEAM)).toBeNull();
  });

  it("keeps only https match links on GameStats or relative to it", () => {
    const html = fixture("schedule").replace('href="/i/bnb-cup/matches/1a18cf2aeec5ccec8bb8f" title', 'href="javascript:alert(1)" title');
    expect(parseSchedule(html, TEAM)?.matches[4]?.url).toBe(RYNHOLEC);
    const none = html.replace(/href="\/i\/bnb-cup\/matches\/1a18cf2aeec5ccec8bb8f"/g, 'href="http://evil.test/x"');
    expect(parseSchedule(none, TEAM)?.matches[4]?.url).toBeNull();
  });
});

describe("parseLeagueMatches", () => {
  it("lists every game of our league for the teams' form", () => {
    const matches = parseLeagueMatches(fixture("schedule"), TEAM);
    expect(matches).toHaveLength(22);
    expect(matches.filter((m) => m.score)).toHaveLength(9);
    expect(matches[0]).toEqual({ kickoff: "2026-11-05 20:30", home: "Lokomotiva", away: "Nové Strašecí", score: [6, 6] });
  });

  it("gives a running game no result yet", () => {
    const matches = parseLeagueMatches(scheduleWithLive("04. 12. 2026 21:50"), TEAM);
    expect(matches.find((m) => m.kickoff === "2026-12-04 21:50")?.score).toBeNull();
  });

  it("returns nothing when the team is not on the page", () => {
    expect(parseLeagueMatches(fixture("schedule"), "HC Neexistuje")).toEqual([]);
  });
});

describe("leanSchedule (the /api/live fast path)", () => {
  it("gives exactly what the full parser gives", () => {
    expect(leanSchedule(fixture("schedule"), TEAM)).toEqual(parseSchedule(fixture("schedule"), TEAM));
    const live = scheduleWithLive("26. 11. 2026 22:05", "3. třetina");
    expect(leanSchedule(live, TEAM)).toEqual(parseSchedule(live, TEAM));
  });

  it("resolves and checks links like the full parser", () => {
    const odd = fixture("schedule")
      .replaceAll('href="/i/bnb-cup/matches/1a18cf2aeec5ccec8bb8f"', 'href="http://evil.test/x"')
      .replaceAll('href="/i/bnb-cup/matches/1a18cf2aeec8863652935"', 'href="matches/relative"')
      .replaceAll('href="/i/bnb-cup/matches/1a18cf2aeeccffbdb737f"', 'href="https://evil.test/matches/y"');
    const lean = leanSchedule(odd, TEAM);
    expect(lean).toEqual(parseSchedule(odd, TEAM));
    expect(lean?.matches.slice(2, 5).map((m) => m.url)).toEqual(["https://evil.test/matches/y", "https://mini.gamestats.cz/i/matches/relative", null]);
  });

  it("returns null when the page does not look as expected", () => {
    expect(leanSchedule("<html></html>", TEAM)).toBeNull();
    expect(leanSchedule(fixture("schedule"), "HC Neexistuje")).toBeNull();
    expect(leanSchedule(fixture("schedule").replace(/data-filter-teams="/g, 'data-x="'), TEAM)).toBeNull();
  });

  it("fingerprints what matters for a rebuild", () => {
    const s = /** @type {import("./schedule.mjs").Schedule} */ (leanSchedule(fixture("schedule"), TEAM));
    expect(fnv1a("")).toBe("811c9dc5");
    expect(fnv1a("a")).toBe("e40c292c");
    expect(scheduleHash(s)).toBe(scheduleHash(structuredClone(s)));
    const changed = structuredClone(s);
    changed.matches[5] = { ...changed.matches[5], score: [1, 0], live: true, home: "HC Lány", away: "Nové Strašecí", kickoff: "2026-12-18 20:15", note: "", url: null };
    expect(scheduleHash(changed)).not.toBe(scheduleHash(s));
  });

  it("computes the Prague day without Intl, across both DST changes", () => {
    expect(pragueDay(new Date("2026-12-07T22:59:00Z"))).toBe("2026-12-07");
    expect(pragueDay(new Date("2026-12-07T23:00:00Z"))).toBe("2026-12-08");
    expect(pragueDay(new Date("2026-07-01T21:59:00Z"))).toBe("2026-07-01");
    expect(pragueDay(new Date("2026-07-01T22:00:00Z"))).toBe("2026-07-02");
    // 29 Mar 2026: CEST from 01:00 UTC; 25 Oct 2026: CET again from 01:00 UTC.
    expect(pragueDay(new Date("2026-03-28T23:30:00Z"))).toBe("2026-03-29");
    expect(pragueDay(new Date("2026-10-24T22:30:00Z"))).toBe("2026-10-25");
    expect(pragueDay(new Date("2026-10-25T22:30:00Z"))).toBe("2026-10-25");
    for (const iso of ["2026-01-15T23:10:00Z", "2026-03-29T00:30:00Z", "2026-03-29T01:30:00Z", "2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z"]) {
      const d = new Date(iso);
      expect(pragueDay(d)).toBe(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(d));
    }
  });
});

describe("parseStandings", () => {
  const standings = parseStandings(fixture("overview"), TEAM);

  it("reads our league's table with every team", () => {
    expect(standings?.league).toBe("2. liga 2026/27");
    expect(standings?.teams).toHaveLength(9);
    expect(standings?.teams.find((t) => t.name === TEAM)).toEqual({
      logoUrl: "https://mini.gamestats.cz/uploads/teams/2b6d980b59d6e8eee30fa02b.jpg",
      rank: "4", name: "HC Lány", gp: 5, w: 3, otw: 0, d: 0, otl: 0, l: 2, score: "34:19", pts: 6,
    });
    expect(standings?.teams[1]?.logoUrl).toBeNull();
  });

  it("returns null when the team is in no table", () => {
    expect(parseStandings(fixture("overview"), "HC Neexistuje")).toBeNull();
  });

  it("finds every column by its header when GameStats adds one", () => {
    // A new "Forma" column after the team name shifts all the others to the right.
    const html = fixture("overview")
      .replaceAll("<th>Tým</th>", '<th>Tým</th><th class="text-end">Forma</th>')
      .replace(/(<tr>\s*<td class="text-end text-secondary">\d+\.<\/td>\s*<td>[\s\S]*?<\/td>)/g, '$1<td class="text-end">VVP</td>');
    const lany = parseStandings(html, TEAM)?.teams.find((t) => t.name === TEAM);
    expect(lany).toMatchObject({ gp: 5, w: 3, otw: 0, d: 0, otl: 0, l: 2, score: "34:19", pts: 6 });
  });
});

describe("parseTeamScoring", () => {
  const scoring = parseTeamScoring(fixture("stats"), TEAM);

  it("keeps only our players of the league-wide table", () => {
    expect(scoring?.league).toBe("2. liga 2026/27");
    expect(scoring?.players).toHaveLength(13);
    expect(scoring?.players[0]).toEqual({
      name: "Jeschke Lukáš",
      photoUrl: "https://mini.gamestats.cz/uploads/players/2855ef0bd525311f936b72d2.jpg",
      url: "https://mini.gamestats.cz/i/bnb-cup/players/1a18e329c0a2202977231",
      id: "1a18e329c0a2202977231", leagueRank: "3", gp: 4, g: 2, a: 12, pts: 14,
    });
  });

  it("finds columns by their header", () => {
    const swapped = fixture("stats").replace(/<th class="text-end">G<\/th>/g, '<th class="text-end">X</th>');
    expect(parseTeamScoring(swapped, TEAM)?.players[0]?.g).toBe(2);
    expect(parseTeamScoring(fixture("stats"), "HC Neexistuje")).toBeNull();
    expect(playerUrl("abc")).toBe("https://mini.gamestats.cz/i/bnb-cup/players/abc");
    expect(TEAM_ID).toMatch(/^[0-9a-f]+$/);
    expect(GOALIE).toBe("Brankář");
  });
});

describe("parseGame", () => {
  const game = parseGame(fixture("game"));

  it("reads the period scores", () => {
    expect(game.periods).toEqual([[1, 5], [2, 6], [0, 2]]);
  });

  it("reads every goal with period, side, running score, scorer and assists", () => {
    expect(game.events).toHaveLength(16);
    expect(game.events[0]).toEqual({ time: "06:53", team: "LAN", side: "away", period: 0, type: "goal", score: [0, 1], scorer: "Švácha Jiří", assists: ["Hořejší Milan"] });
    expect(game.events.at(-1)).toMatchObject({ time: "43:34", period: 2, score: [3, 13], scorer: "Köhler Michael" });
    expect(game.events.map((e) => e.period)).toEqual([...game.events.map((e) => e.period)].sort());
  });

  it("reads both line-ups with positions and per-game points", () => {
    expect(game.lineups.map((l) => [l.team, l.players.length])).toEqual([["Rynholec", 11], ["HC Lány", 11]]);
    const ours = game.lineups[1]?.players ?? [];
    expect(ours[0]).toEqual({ number: "2", name: "Cepák Tomáš", id: "1a18e23bc27c545dc010a", position: "Brankář", g: 0, a: 0, pim: 0 });
    expect(ours.find((p) => p.name === "Köhler Michael")).toMatchObject({ position: "Útočník", g: 7, a: 1 });
    expect(ours.reduce((s, p) => s + p.g, 0)).toBe(13);
  });

  it("names periods, overtime and shoot-out", () => {
    expect(PERIOD_NAMES).toHaveLength(5);
    const html = fixture("game").replace(/<div class="tl-period">2\. třetina</, '<div class="tl-period">Prodloužení<').replace(/<div class="tl-period">3\. třetina</, '<div class="tl-period">Nájezdy<');
    const periods = new Set(parseGame(html).events.map((e) => e.period));
    expect([...periods]).toEqual([0, 3, 4]);
  });

  it("copes with an empty page", () => {
    expect(parseGame("<html></html>")).toEqual({ periods: null, events: [], lineups: [] });
  });
});

describe("player pages", () => {
  it("reads a skater's season line, number, position and game log", () => {
    const page = parsePlayerPage(fixture("player"));
    expect(page).toMatchObject({ number: 4, position: "Obránce", gp: 4, g: 5, a: 7, pts: 12, pim: 0 });
    expect(page.photoUrl).toBe("https://mini.gamestats.cz/uploads/players/b64842c7737b36df78c64930.jpg");
    expect(page.seasons).toEqual([{ season: "2026/27", competition: "BNB Cup 2. liga 2026/27", team: "HC Lány", number: 4, gp: 4, g: 5, a: 7, pts: 12, pim: 0 }]);
    expect(page.matches[0]).toEqual({ kickoff: "2026-12-04 21:50", opponent: "Rynholec", g: 2, a: 3, pts: 5, pim: 0 });
  });

  it("reads a goalie's page", () => {
    const page = parsePlayerPage(fixture("goalie"));
    expect(page).toMatchObject({ number: 2, position: "Brankář", gp: 5, pts: 0 });
    expect(page.matches).toHaveLength(5);
  });

  it("refuses a season table without a games column", () => {
    expect(() => parsePlayerPage(fixture("player").replace(/<th[^>]*>Z<\/th>/, "<th>Zápasy</th>"))).toThrow(/without a Z column/);
  });

  it("takes the newest HC Lány season and ignores other teams", () => {
    const html = fixture("player").replace(/(<tbody>\s*)(<tr)/, "$1<tr><td>2027/28</td><td>Jiná liga</td><td>Old Stars</td><td>9</td><td>9</td><td>9</td><td>9</td><td>18</td><td>2</td></tr>$2");
    const page = parsePlayerPage(html);
    expect(page.seasons).toHaveLength(2);
    expect(page).toMatchObject({ gp: 4, number: 4 });
  });

  it("reads the per-game overview alone", () => {
    expect(parsePlayerMatches(fixture("goalie")).map((m) => m.opponent)).toContain("Rynholec");
    expect(parsePlayerMatches("<html></html>")).toEqual([]);
  });
});

describe("scorers per game", () => {
  it("collects scorers by kick-off, best first, and skips games without a point", () => {
    const byKickoff = scorersByMatch([
      { name: "Hauf Ivan", matches: [{ kickoff: "k1", g: 2, a: 3, pts: 5 }, { kickoff: "k2", g: 0, a: 0, pts: 0 }] },
      { name: "Köhler Michael", matches: [{ kickoff: "k1", g: 7, a: 1, pts: 8 }] },
      { name: "Brejník Petr", matches: [{ kickoff: "k1", g: 1, a: 4, pts: 5 }] },
    ]);
    expect([...byKickoff.keys()]).toEqual(["k1"]);
    expect(byKickoff.get("k1")?.map((s) => s.name)).toEqual(["Köhler Michael", "Hauf Ivan", "Brejník Petr"]);
  });

  it("rebuilds per-player rows from the snapshot", () => {
    const rows = playerMatchesFromArchive({ k1: [{ name: "A", g: 1, a: 0, pts: 1 }, { name: "X", g: 1, a: 0, pts: 1 }] }, ["A", "B"]);
    expect(rows).toEqual([{ name: "A", matches: [{ kickoff: "k1", g: 1, a: 0, pts: 1 }] }, { name: "B", matches: [] }]);
    expect(playerMatchesFromArchive(null, ["A"])).toEqual([{ name: "A", matches: [] }]);
  });
});

describe("fetching pages", () => {
  it("reads match pages and leaves out failed or foreign ones", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async (/** @type {URL} */ url) => (String(url).includes("broken") ? new Response("", { status: 500 }) : new Response(fixture("game")))));
    const games = await fetchGames([
      { kickoff: "2026-12-04 21:50", home: "Rynholec", away: "HC Lány", url: RYNHOLEC },
      { kickoff: "2026-12-05 20:00", home: "A", away: "HC Lány", url: "/i/bnb-cup/matches/broken" },
      { kickoff: "2026-12-06 20:00", home: "B", away: "HC Lány", url: "https://evil.test/matches/x" },
    ]);
    expect([...games.keys()]).toEqual(["2026-12-04 21:50"]);
    expect(games.get("2026-12-04 21:50")).toMatchObject({ url: RYNHOLEC, periods: [[1, 5], [2, 6], [0, 2]] });
    expect(matchSlug({ kickoff: "2026-12-04 21:50", home: "Rynholec", away: "HC Lány" })).toBe("2026-12-04-rynholec");
  });

  it("reads player pages and leaves out failed ones", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async (/** @type {string} */ url) => (url.endsWith("/bad") ? new Response("", { status: 404 }) : new Response(fixture("player")))));
    const pages = await fetchPlayerPages([{ name: "Hauf Ivan", url: "https://x.test/players/1" }, { name: "Nikdo", url: "https://x.test/players/bad" }]);
    expect([...pages.keys()]).toEqual(["Hauf Ivan"]);
    expect(pages.get("Hauf Ivan")?.pts).toBe(12);
  });
});
