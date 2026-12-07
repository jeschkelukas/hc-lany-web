// @ts-check
// The guards of the data update: within one season numbers never go down, and thinner data than
// the committed snapshot is taken as a GameStats glitch.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SNAPSHOT_PATH, guardSchedule, guardScoring, guardStandings, loadSnapshot, mergeMatchScorers, pragueDate } from "./snapshot.mjs";

/** @import { Scoring, ScoringPlayer } from "./scoring.mjs" */
/** @import { Standings, StandingsTeam } from "./standings.mjs" */
/** @import { Schedule, ScheduleMatch } from "./schedule.mjs" */

/** @param {number[]} pts @returns {Scoring} */
const scoring = (pts) => ({
  league: "2. liga 2026/27",
  players: pts.map((p, i) => /** @type {ScoringPlayer} */ ({ name: `P${i}`, photoUrl: null, url: "", id: null, leagueRank: "1", gp: 1, g: p, a: 0, pts: p })),
});
/** @param {number[]} gp @returns {Standings} */
const standings = (gp) => ({
  league: "2. liga 2026/27",
  teams: gp.map((n, i) => /** @type {StandingsTeam} */ ({ logoUrl: null, rank: String(i + 1), name: `T${i}`, gp: n, w: 0, otw: 0, d: 0, otl: 0, l: 0, score: "0:0", pts: 0 })),
});
/** @param {Partial<ScheduleMatch>[]} matches @returns {Schedule} */
const schedule = (matches) => ({
  league: "2. liga 2026/27",
  matches: matches.map((m, i) => ({ kickoff: `2026-12-0${i + 1} 20:00`, home: "HC Lány", away: "X", score: null, live: false, note: "", url: null, ...m })),
});

describe("guards", () => {
  it("take fresh data that has at least as much as before", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fresh = scoring([3, 2]);
    expect(guardScoring(fresh, scoring([3, 1]), true)).toBe(fresh);
    expect(guardScoring(fresh, scoring([3, 2]), true)).toBe(fresh);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it("keep the archived data when the fresh data are thinner", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const archived = scoring([5, 2]);
    expect(guardScoring(scoring([3, 2]), archived, true)).toBe(archived);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("scoring: fresh data looks incomplete (5 < 7)"));
    const table = standings([5, 5]);
    expect(guardStandings(standings([5, 4]), table, true)).toBe(table);
    const played = schedule([{ score: [1, 0] }, { score: [2, 2] }]);
    expect(guardSchedule(schedule([{ score: [1, 0] }, {}]), played, true)).toBe(played);
  });

  it("start from scratch in a new season or without a snapshot", () => {
    const fresh = scoring([1]);
    expect(guardScoring(fresh, scoring([9]), false)).toBe(fresh);
    expect(guardScoring(fresh, null, true)).toBe(fresh);
    expect(guardStandings(standings([0]), undefined, true).teams[0]?.gp).toBe(0);
  });

  it("do not count a running game as played", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const archived = schedule([{ score: [1, 0] }, { score: [2, 1] }]);
    const fresh = schedule([{ score: [1, 0] }, { score: [2, 1], live: true }]);
    expect(guardSchedule(fresh, archived, true)).toBe(archived);
    expect(guardSchedule(archived, fresh, true)).toBe(archived);
  });
});

describe("mergeMatchScorers", () => {
  const s = (/** @type {string} */ name, /** @type {number} */ g, /** @type {number} */ a) => ({ name, g, a, pts: g + a });

  it("keeps whichever list records more goals and assists per game, fresh on a tie", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fresh = new Map([["k1", [s("A", 1, 0)]], ["k2", [s("B", 2, 1)]], ["k3", [s("C", 1, 1)]]]);
    const merged = mergeMatchScorers(fresh, { k1: [s("A", 1, 0), s("D", 0, 1)], k2: [s("B", 1, 1)], k3: [s("X", 2, 0)], k0: [s("E", 1, 0)] }, true);
    expect(merged.get("k1")?.map((x) => x.name)).toEqual(["A", "D"]);
    expect(merged.get("k2")?.[0]?.g).toBe(2);
    expect(merged.get("k3")?.[0]?.name).toBe("C");
    expect(merged.get("k0")?.[0]?.name).toBe("E");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("takes the fresh lists in a new season", () => {
    const fresh = new Map([["k1", [s("A", 1, 0)]]]);
    expect([...mergeMatchScorers(fresh, { k9: [s("B", 5, 5)] }, false).keys()]).toEqual(["k1"]);
    expect(mergeMatchScorers(fresh, null, true)).toEqual(fresh);
  });
});

describe("snapshot file", () => {
  const dir = mkdtempSync(join(tmpdir(), "hc-lany-snapshot-"));

  it("loads the committed snapshot", () => {
    const path = join(dir, "ok.json");
    writeFileSync(path, JSON.stringify({ league: "2. liga 2026/27" }));
    expect(loadSnapshot(path)?.league).toBe("2. liga 2026/27");
  });

  it("treats a missing or unreadable snapshot as none", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(loadSnapshot(join(dir, "missing.json"))).toBeNull();
    const broken = join(dir, "broken.json");
    writeFileSync(broken, "{ not json");
    expect(loadSnapshot(broken)).toBeNull();
    expect(SNAPSHOT_PATH).toBe("data/gamestats/snapshot.json");
  });

  it("gives the Prague calendar day", () => {
    expect(pragueDate(new Date("2026-12-07T23:30:00Z"))).toBe("2026-12-08");
  });
});
