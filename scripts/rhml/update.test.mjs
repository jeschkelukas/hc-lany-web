// @ts-check
// The RHML updater on a saved real API response (rhml.cz, 12 Dec 2026, trimmed to the mapped players and
// to the fields the updater reads – no birth dates). run() works on a temporary copy of the data files
// with a mocked fetch.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { applyPlayers, count, fetchPlayers, run, htmlText, isRhmlRow, parsePlayers, playerRows, seasonLabel, updateEntries } from "./update.mjs";

/** @import { RhmlApiPlayer, RhmlConfig } from "./update.mjs" */

const LEAGUE = "RHML – Regionální hokejová mělnická liga";
/** @type {RhmlConfig} */
const cfg = { site: "https://rhml.cz", apiBase: "https://rhml.cz/wp-json/sportspress/v2", leagues: { 5: LEAGUE } };
const fixture = JSON.parse(readFileSync(new URL("./__fixtures__/players.json", import.meta.url), "utf8"));
const players = parsePlayers(fixture, cfg.site);
const player = (/** @type {number} */ id) => {
  const p = players.get(id);
  if (!p) throw new Error(`fixture has no player ${id}`);
  return p;
};

describe("helpers", () => {
  it("reads the text of a team link", () => {
    expect(htmlText('<a href="https://rhml.cz/team/ab-neratovice/">AB Neratovice</a>')).toBe("AB Neratovice");
    expect(htmlText("HC &#8222;Sršni&#8220; &amp; Co&nbsp;B &#x2013; x &bogus;")).toBe("HC „Sršni“ & Co B – x &bogus;");
    expect(htmlText(null)).toBe("");
  });

  it("accepts counts as numbers or digit strings only", () => {
    expect(count(16, "gp")).toBe(16);
    expect(count(" 16 ", "gp")).toBe(16);
    expect(() => count("1.5", "gp")).toThrow(/gp is not a count/);
    expect(() => count(-1, "gp")).toThrow();
    expect(() => count(undefined, "gp")).toThrow();
  });

  it("writes seasons as 2026/27 and ignores totals and headers", () => {
    expect(seasonLabel("2026/2027")).toBe("2026/27");
    expect(seasonLabel("2026-27")).toBe("2026/27");
    expect(seasonLabel("2099/2100")).toBe("2099/00");
    expect(seasonLabel("2026/2028")).toBeNull();
    expect(seasonLabel("Celkem")).toBeNull();
    expect(seasonLabel(undefined)).toBeNull();
  });
});

describe("parsePlayers", () => {
  it("reads every player of the saved response", () => {
    expect([...players.keys()].sort((a, b) => a - b)).toEqual([732, 734, 1828, 1831, 2556, 2558]);
    expect(player(1828).link).toBe("https://rhml.cz/player/kohler-michael/");
  });

  it("takes an empty statistics list as no games", () => {
    expect(parsePlayers([{ id: 1, link: "https://rhml.cz/player/x/", statistics: [] }], cfg.site).get(1)?.statistics).toEqual({});
  });

  it("rejects a response it does not understand", () => {
    expect(() => parsePlayers({ code: "rest_error" }, cfg.site)).toThrow(/not a list/);
    expect(() => parsePlayers([null], cfg.site)).toThrow(/not an object/);
    expect(() => parsePlayers([{ id: "1", link: "https://rhml.cz/player/x/", statistics: {} }], cfg.site)).toThrow(/unexpected player/);
    expect(() => parsePlayers([{ id: 1, link: "https://evil.test/player/x/", statistics: {} }], cfg.site)).toThrow(/unexpected player/);
    expect(() => parsePlayers([{ id: 1, link: "https://rhml.cz/player/x/", statistics: "x" }], cfg.site)).toThrow(/no statistics/);
  });
});

describe("playerRows", () => {
  it("builds the current-season row from the player page numbers", () => {
    expect(playerRows(cfg, player(1828), "2026/27")).toEqual({
      rows: [{ season: "2026/27", club: "AB Neratovice", league: LEAGUE, gp: 11, g: 22, a: 8, pts: 30, pim: 6, gaa: null, svp: null, sources: ["https://rhml.cz/player/kohler-michael/"] }],
      unknown: [],
    });
    expect(playerRows(cfg, player(2556), "2026/27").rows.map((r) => [r.club, r.gp, r.pim])).toEqual([["Danzas Hockey Team", 8, 10]]);
  });

  it("gives no row for a season without games", () => {
    expect(playerRows(cfg, player(732), "2026/27").rows).toEqual([]); // registered, 0 games
    expect(playerRows(cfg, player(2558), "2026/27").rows).toEqual([]); // not registered
  });

  it("reproduces the rows checked by hand for earlier seasons", () => {
    expect(playerRows(cfg, player(1831), "2025/26").rows.map((r) => [r.gp, r.g, r.a, r.pts, r.pim])).toEqual([[11, 8, 0, 8, 12]]);
    expect(playerRows(cfg, player(734), "2022/23").rows.map((r) => [r.gp, r.g, r.a, r.pts, r.pim])).toEqual([[13, 9, 20, 29, 8]]);
  });

  /** @param {Record<string, unknown>} line @returns {RhmlApiPlayer} */
  const one = (line, league = "5") => ({ id: 9, link: "https://rhml.cz/player/x/", statistics: { [league]: { 30: { name: "2026/2027", team: "<a>Team</a>", gp: "4", g: 0, a: 1, pim: 2, ...line } } } });

  it("adds the goalie numbers and counts points when the line has none", () => {
    expect(playerRows(cfg, one({ ga: 10, sv: 90, p: undefined }), "2026/27").rows[0]).toMatchObject({ pts: 1, gaa: 2.5, svp: 90 });
  });

  it("reports games in a league the config does not name instead of writing them", () => {
    expect(playerRows(cfg, one({}, "20"), "2026/27")).toEqual({ rows: [], unknown: ["league 20: 4 GP"] });
  });

  it("throws on a line it cannot trust", () => {
    expect(() => playerRows(cfg, one({ g: "x" }), "2026/27")).toThrow(/g is not a count/);
    expect(() => playerRows(cfg, one({ team: "-" }), "2026/27")).toThrow(/no team/);
  });
});

describe("updateEntries", () => {
  const src = "https://rhml.cz/player/kohler-michael/";
  const row = (/** @type {string} */ season, over = {}) => ({ season, club: "AB Neratovice", league: LEAGUE, gp: 3, g: 1, a: 1, pts: 2, pim: 0, gaa: null, svp: null, sources: [src], ...over });
  const fresh = (/** @type {Record<string, unknown>} */ over = {}) => ({ ...row("2026/27"), gp: 11, g: 22, a: 8, pts: 30, pim: 6, ...over });
  const log = () => {};

  it("rewrites only this season's player-page rows and keeps their honours", () => {
    const honours = [{ cs: "3. místo", en: "3rd place" }];
    const entries = [
      row("2025/26"),
      row("2026/27", { honours }),
      { season: "2026/27", club: "AB Neratovice", league: LEAGUE, gp: 1, sources: ["https://rhml.cz/event/2526/"] },
      { season: "2026/27", club: "HC Lány", league: "BNB Cup 2. liga", sources: ["https://mini.gamestats.cz"] },
    ];
    const next = updateEntries(cfg, entries, "2026/27", [fresh()], log);
    expect(next?.map((e) => [e.season, e.club, e.gp])).toEqual([["2025/26", "AB Neratovice", 3], ["2026/27", "AB Neratovice", 11], ["2026/27", "AB Neratovice", 1], ["2026/27", "HC Lány", undefined]]);
    expect(next?.[1]?.honours).toEqual(honours);
  });

  it("adds a new season after the earlier ones", () => {
    expect(updateEntries(cfg, [row("2025/26")], "2026/27", [fresh()], log)?.map((e) => e.season)).toEqual(["2025/26", "2026/27"]);
  });

  it("returns null when nothing changes", () => {
    expect(updateEntries(cfg, [row("2025/26"), fresh()], "2026/27", [fresh()], log)).toBeNull();
    expect(updateEntries(cfg, [row("2025/26")], "2026/27", [], log)).toBeNull();
  });

  it("never lets the season go backwards", () => {
    const msgs = /** @type {string[]} */ ([]);
    expect(updateEntries(cfg, [fresh()], "2026/27", [fresh({ gp: 10, pts: 29 })], (m) => msgs.push(m))).toBeNull();
    expect(updateEntries(cfg, [fresh()], "2026/27", [], (m) => msgs.push(m))).toBeNull();
    expect(msgs).toEqual([
      "AB Neratovice (RHML – Regionální hokejová mělnická liga): gp, pts would go down, previous values kept",
      "AB Neratovice (RHML – Regionální hokejová mělnická liga): no longer listed by the source, previous row kept",
    ]);
  });

  it("owns only rows of a configured league with a player-page source", () => {
    const owned = isRhmlRow(cfg);
    expect(owned(row("2026/27"))).toBe(true);
    expect(owned(row("2026/27", { sources: ["https://rhml.cz/event/1/"] }))).toBe(false);
    expect(owned(row("2026/27", { league: "PHM Cup – Sport divize" }))).toBe(false);
    expect(owned({ season: "2026/27" })).toBe(false);
  });
});

describe("fetchPlayers", () => {
  it("asks for all mapped players in one request, without _fields", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchPlayers(cfg, [1828, 2556])).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(/** @type {unknown[]} */ (fetchMock.mock.calls[0])?.[0])).toBe("https://rhml.cz/wp-json/sportspress/v2/players?include=1828,2556&per_page=100");
  });

  it("fails on an HTTP error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 503 })));
    await expect(fetchPlayers(cfg, [1])).rejects.toThrow(/HTTP 503/);
  });
});

describe("applyPlayers", () => {
  const external = () => JSON.parse(JSON.stringify({
    "michael-kohler": { name: "Michael Köhler", entries: [{ season: "2026/27", club: "AB Neratovice", league: LEAGUE, gp: 10, g: 20, a: 8, pts: 28, pim: 6, gaa: null, svp: null, sources: ["https://rhml.cz/player/kohler-michael/"] }], sources: ["https://rhml.cz/player/kohler-michael/"] },
  }));
  const mapped = [
    { slug: "michael-kohler", name: "Michael Köhler", rhmlId: 1828 },
    { slug: "bretislav-mairych", name: "Břetislav Mairych", rhmlId: 2556 },
    { slug: "jiri-suk", name: "Jiří Suk", rhmlId: 732 },
    { slug: "nobody", name: "Nobody", rhmlId: 1 },
  ];

  it("updates the saved response's players and reports what it did", () => {
    const data = external();
    const msgs = /** @type {string[]} */ ([]);
    expect(applyPlayers(cfg, data, mapped, players, "2026/27", "2026-12-12", (m) => msgs.push(m))).toBe(2);
    expect(data["michael-kohler"]).toMatchObject({ checkedAt: "2026-12-12", entries: [{ gp: 11, g: 22, pts: 30 }] });
    expect(data["bretislav-mairych"]).toMatchObject({ name: "Břetislav Mairych", entries: [{ club: "Danzas Hockey Team", gp: 8 }], sources: ["https://rhml.cz/player/bretislav-mairych/"] });
    expect(data["jiri-suk"]).toBeUndefined();
    expect(msgs).toEqual([
      "michael-kohler — 2026/27 AB Neratovice 11 GP 22+8",
      "bretislav-mairych — 2026/27 Danzas Hockey Team 8 GP 0+0",
      "nobody — RHML player 1 not in the response, rows kept",
    ]);
    expect(applyPlayers(cfg, data, mapped, players, "2026/27", "2026-12-13", () => {})).toBe(0);
  });

  it("notes games in an unmapped league", () => {
    const msgs = /** @type {string[]} */ ([]);
    applyPlayers({ ...cfg, leagues: {} }, {}, mapped.slice(0, 1), players, "2026/27", "2026-12-12", (m) => msgs.push(m));
    expect(msgs).toEqual(["note — michael-kohler has 2026/27 games in an unmapped league 5: 11 GP; add the league to rhml.json to show them"]);
  });
});

describe("run", () => {
  const now = new Date("2026-12-12T03:05:00Z");
  /** @param {object | null} config @param {object} [state] */
  const repo = (config, state) => {
    const root = mkdtempSync(join(tmpdir(), "rhml-"));
    mkdirSync(join(root, "data/players"), { recursive: true });
    if (config) writeFileSync(join(root, "data/players/rhml.json"), JSON.stringify(config));
    if (state) writeFileSync(join(root, "data/players/rhml-state.json"), JSON.stringify(state));
    writeFileSync(join(root, "data/players/external.json"), JSON.stringify({ "michael-kohler": { name: "Michael Köhler", entries: [], sources: [] } }));
    return root;
  };
  const read = (/** @type {string} */ root, /** @type {string} */ file) => JSON.parse(readFileSync(join(root, "data/players", file), "utf8"));
  const config = { ...cfg, players: [{ slug: "michael-kohler", name: "Michael Köhler", rhmlId: 1828 }, { slug: "jiri-suk", name: "Jiří Suk", rhmlId: 732, watch: false }] };
  const stubFetch = () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it("writes the changed rows and the state, and only asks for watched players", async () => {
    const root = repo(config);
    const fetchMock = stubFetch();
    const msgs = /** @type {string[]} */ ([]);
    await run({ root, argv: [], now, log: (m) => msgs.push(m) });
    expect(String(/** @type {unknown[]} */ (fetchMock.mock.calls[0])?.[0])).toContain("include=1828&");
    expect(read(root, "external.json")["michael-kohler"].entries).toHaveLength(1);
    expect(read(root, "rhml-state.json")).toEqual({ lastSuccess: now.toISOString(), season: "2026/27", playersChanged: 1 });
    expect(msgs.at(-1)).toBe("rhml: updated 1 player(s) in data/players/external.json (2026/27)");

    await run({ root, argv: ["--force"], now, log: (m) => msgs.push(m) });
    expect(msgs.at(-1)).toBe("rhml: no changes (2026/27)");
    rmSync(root, { recursive: true });
  });

  it("writes nothing on a dry run", async () => {
    const root = repo(config);
    stubFetch();
    const msgs = /** @type {string[]} */ ([]);
    await run({ root, argv: ["--dry-run"], now, log: (m) => msgs.push(m) });
    expect(read(root, "external.json")["michael-kohler"].entries).toEqual([]);
    expect(msgs.at(-1)).toBe("rhml: dry run, 1 player(s) would change (2026/27)");
    rmSync(root, { recursive: true });
  });

  it("skips within the interval, without a config and without players", async () => {
    const fetchMock = stubFetch();
    const msgs = /** @type {string[]} */ ([]);
    const recent = repo(config, { lastSuccess: "2026-12-11T20:00:00Z" });
    await run({ root: recent, argv: [], now, log: (m) => msgs.push(m) });
    const empty = repo({ ...cfg, players: [] });
    await run({ root: empty, argv: [], now, log: (m) => msgs.push(m) });
    const none = repo(null);
    await run({ root: none, argv: [], now, warn: (m) => msgs.push(m) });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(msgs).toEqual([
      "rhml: last successful run 2026-12-11T20:00:00Z is less than 20 h ago, skipping (use --force)",
      "rhml: no players mapped",
      "rhml: data/players/rhml.json missing, nothing to do",
    ]);
    for (const r of [recent, empty, none]) rmSync(r, { recursive: true });
  });
});
