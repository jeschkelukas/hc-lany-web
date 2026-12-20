// @ts-check
// When the data update runs (scripts/gate.mjs → gateReason, gateOutputs).
import { describe, expect, it } from "vitest";
import { fixture } from "./__fixtures__/index.mjs";
import { DAILY_HOUR, GAME_REFRESH_DAYS, GAME_WATCH_DAYS, gameDue, gamePageChanged, gamesToWatch, gateOutputs, gateReason, isDailyWindow, isHourlyWindow, kickoffDate, photoChanged, PHOTO_REASON } from "./plan.mjs";
import { parseGame } from "./game.mjs";
import { leanSchedule } from "./lean.mjs";
import { TEAM } from "./util.mjs";

/** @import { Schedule } from "./schedule.mjs" */

const NOON = new Date("2026-12-07T11:00:00Z");
const fresh = /** @type {Schedule} */ (leanSchedule(fixture("schedule"), TEAM));
/** @returns {Schedule} */
const copy = () => structuredClone(fresh);

describe("gateReason", () => {
  it("skips when nothing changed", () => {
    expect(gateReason({ fresh, snapshot: { schedule: copy() }, now: NOON })).toBeNull();
  });

  it("runs when forced, without a snapshot or in a new season", () => {
    expect(gateReason({ fresh, snapshot: { schedule: copy() }, now: NOON, force: true })).toBe("forced");
    expect(gateReason({ fresh, snapshot: null, now: NOON })).toBe("no snapshot");
    expect(gateReason({ fresh, snapshot: { schedule: null }, now: NOON })).toBe("no snapshot");
    const old = copy();
    old.league = "2. liga 2025/26";
    expect(gateReason({ fresh, snapshot: { schedule: old }, now: NOON })).toBe("new season");
  });

  it("runs for a new or changed result", () => {
    const before = copy();
    before.matches[4] = { ...before.matches[4], score: null, kickoff: "2026-12-04 21:50", home: "Rynholec", away: "HC Lány", live: false, note: "", url: null };
    expect(gateReason({ fresh, snapshot: { schedule: before }, now: NOON })).toBe("result Rynholec – HC Lány 3:13");
    const corrected = copy();
    corrected.matches[0] = { ...corrected.matches[0], score: [4, 5], kickoff: "2026-11-13 20:15", home: "HC Lány", away: "Kralovice 1944", live: false, note: "", url: null };
    expect(gateReason({ fresh, snapshot: { schedule: corrected }, now: NOON })).toBe("result HC Lány – Kralovice 1944 4:6");
  });

  it("runs once a game that was live is final, but not for a running score", () => {
    const wasLive = copy();
    wasLive.matches[4] = { ...wasLive.matches[4], live: true, kickoff: "2026-12-04 21:50", home: "Rynholec", away: "HC Lány", score: [3, 13], note: "", url: null };
    expect(gateReason({ fresh, snapshot: { schedule: wasLive }, now: NOON })).toMatch(/^result Rynholec/);
    const running = copy();
    running.matches[5] = { ...running.matches[5], live: true, score: [1, 0], kickoff: "2026-12-18 20:15", home: "HC Lány", away: "Nové Strašecí", note: "", url: null };
    expect(gateReason({ fresh: running, snapshot: { schedule: copy() }, now: NOON })).toBeNull();
  });

  it("runs when one of our games is added, moved or removed", () => {
    const moved = copy();
    moved.matches[6] = { ...moved.matches[6], kickoff: "2027-01-08 20:30", home: "Delfins Zátiší", away: "HC Lány", score: null, live: false, note: "", url: null };
    expect(gateReason({ fresh, snapshot: { schedule: moved }, now: NOON })).toBe("schedule changed (Delfins Zátiší – HC Lány, 2027-01-07 20:30)");
    const fewer = copy();
    fewer.matches.pop();
    expect(gateReason({ fresh: fewer, snapshot: { schedule: copy() }, now: NOON })).toBe("schedule changed (Lokomotiva – HC Lány, 2027-03-26 21:50)");
    const undated = copy();
    undated.matches.push({ kickoff: null, home: "HC Lány", away: "Old Stars", score: null, live: false, note: "", url: null });
    expect(gateReason({ fresh: undated, snapshot: { schedule: copy() }, now: NOON })).toBe("schedule changed (HC Lány – Old Stars, no date)");
  });

  it("runs the daily refresh at 04:00–04:14 Prague time", () => {
    expect(gateReason({ fresh, snapshot: { schedule: copy() }, now: new Date("2026-12-07T03:05:00Z") })).toBe("daily refresh");
  });
});

describe("isDailyWindow", () => {
  it("follows Prague time in winter and summer", () => {
    expect(DAILY_HOUR).toBe(4);
    expect(isDailyWindow(new Date("2026-12-07T03:00:00Z"))).toBe(true);
    expect(isDailyWindow(new Date("2026-12-07T03:14:59Z"))).toBe(true);
    expect(isDailyWindow(new Date("2026-12-07T03:15:00Z"))).toBe(false);
    expect(isDailyWindow(new Date("2026-12-07T04:00:00Z"))).toBe(false);
    expect(isDailyWindow(new Date("2026-07-07T02:05:00Z"))).toBe(true);
    expect(isDailyWindow(new Date("2026-07-07T03:05:00Z"))).toBe(false);
  });

  it("switches on the EU change days", () => {
    // 29 Mar 2026 and 25 Oct 2026: the change happens at 01:00 UTC, before the 04:00 window.
    expect(isDailyWindow(new Date("2026-03-29T02:05:00Z"))).toBe(true);
    expect(isDailyWindow(new Date("2026-03-28T03:05:00Z"))).toBe(true);
    expect(isDailyWindow(new Date("2026-10-25T03:05:00Z"))).toBe(true);
    expect(isDailyWindow(new Date("2026-10-24T02:05:00Z"))).toBe(true);
  });
});

describe("gameDue", () => {
  const m = { kickoff: "2026-12-04 21:50" };

  it("reads a game page that is missing or up to two weeks old", () => {
    expect(GAME_REFRESH_DAYS).toBe(14);
    expect(kickoffDate(m).toISOString()).toBe("2026-12-04T20:50:00.000Z");
    expect(gameDue(m, null, new Date("2027-03-01T00:00:00Z"))).toBe(true);
    expect(gameDue(m, {}, new Date("2026-12-18T20:50:00Z"))).toBe(true);
    expect(gameDue(m, {}, new Date("2026-12-18T20:51:00Z"))).toBe(false);
  });
});

describe("gamesToWatch", () => {
  // Rynholec – HC Lány 3:13 kicked off on 2026-12-04 at 21:50 Prague time (20:50 UTC).
  /** @param {string} iso */
  const watched = (iso) => gamesToWatch({ fresh, now: new Date(iso) }).map((m) => `${m.home} – ${m.away}`);

  it("reads the pages of finished games up to three days old on the first run of an hour", () => {
    expect(GAME_WATCH_DAYS).toBe(3);
    expect(watched("2026-12-05T10:00:00Z")).toEqual(["Rynholec – HC Lány"]);
    expect(watched("2026-12-07T20:00:00Z")).toEqual(["Rynholec – HC Lány"]);
    expect(watched("2026-12-07T21:00:00Z")).toEqual([]);
    expect(watched("2026-12-04T20:00:00Z")).toEqual([]);
  });

  it("reads nothing on the other runs of the hour or for a live game", () => {
    expect(isHourlyWindow(new Date("2026-12-05T10:14:59Z"))).toBe(true);
    expect(isHourlyWindow(new Date("2026-12-05T10:15:00Z"))).toBe(false);
    expect(watched("2026-12-05T10:30:00Z")).toEqual([]);
    const live = copy();
    live.matches = live.matches.map((m) => ({ ...m, live: true }));
    expect(gamesToWatch({ fresh: live, now: new Date("2026-12-05T10:00:00Z") })).toEqual([]);
  });
});

describe("gamePageChanged", () => {
  const page = parseGame(fixture("game"));
  /** @type {[number, number]} */
  const score = [3, 13];
  const stored = () => ({ url: "https://mini.gamestats.cz/i/bnb-cup/matches/x", checkedAt: "2026-12-05T10:00:00Z", ...structuredClone(page) });

  it("ignores an unchanged page and the stored url and check time", () => {
    expect(gamePageChanged(stored(), page, score)).toBe(false);
  });

  it("sees a corrected scorer, assist or line-up and a game that is not stored yet", () => {
    const scorer = stored();
    scorer.events = scorer.events.map((e, i) => (i === 0 ? { ...e, scorer: "Someone Else" } : e));
    expect(gamePageChanged(scorer, page, score)).toBe(true);
    const assist = stored();
    assist.events = assist.events.map((e, i) => (i === 0 ? { ...e, assists: [] } : e));
    expect(gamePageChanged(assist, page, score)).toBe(true);
    const lineup = stored();
    lineup.lineups = lineup.lineups.map((l, i) => (i === 0 ? { ...l, players: l.players.map((p, j) => (j === 0 ? { ...p, g: p.g + 1 } : p)) } : l));
    expect(gamePageChanged(lineup, page, score)).toBe(true);
    expect(gamePageChanged(null, page, score)).toBe(true);
  });

  it("takes a page with missing goals as a glitch", () => {
    const thin = { ...page, events: page.events.slice(0, 5) };
    expect(gamePageChanged(stored(), thin, score)).toBe(false);
  });
});

describe("photoChanged", () => {
  /** @param {string} id */
  const url = (id) => `https://mini.gamestats.cz/uploads/players/${id}.jpg`;
  const stored = { "Braun Jan": { photoUrl: url("old") }, "Cepák Tomáš": { photoUrl: url("c") } };

  it("names the first player with a new photo and ignores unread, missing and unknown players", () => {
    expect(photoChanged(stored, new Map([["Cepák Tomáš", { photoUrl: url("c") }]]))).toBeNull();
    expect(photoChanged(stored, new Map([["Braun Jan", { photoUrl: null }], ["Nový Hráč", { photoUrl: url("n") }]]))).toBeNull();
    expect(photoChanged(stored, new Map([["Cepák Tomáš", { photoUrl: url("c") }], ["Braun Jan", { photoUrl: url("new") }]]))).toBe("Braun Jan");
    expect(photoChanged({ "Braun Jan": { photoUrl: null } }, new Map([["Braun Jan", { photoUrl: url("first") }]]))).toBe("Braun Jan");
    expect(photoChanged(null, new Map([["Braun Jan", { photoUrl: url("x") }]]))).toBeNull();
  });
});

describe("gateOutputs", () => {
  it("runs the update for any reason and reads player pages on daily, forced and new-season runs", () => {
    expect(gateOutputs({ reason: null, force: false, now: NOON })).toEqual({ full: false, daily: false });
    expect(gateOutputs({ reason: "result A – B 1:0", force: false, now: NOON })).toEqual({ full: true, daily: false });
    expect(gateOutputs({ reason: "check failed (timeout)", force: false, now: NOON })).toEqual({ full: true, daily: false });
    expect(gateOutputs({ reason: "forced", force: true, now: NOON })).toEqual({ full: true, daily: true });
    expect(gateOutputs({ reason: "no snapshot", force: false, now: NOON })).toEqual({ full: true, daily: true });
    expect(gateOutputs({ reason: "new season", force: false, now: NOON })).toEqual({ full: true, daily: true });
    expect(gateOutputs({ reason: "daily refresh", force: false, now: new Date("2026-12-07T03:05:00Z") })).toEqual({ full: true, daily: true });
    expect(gateOutputs({ reason: `${PHOTO_REASON} (Braun Jan)`, force: false, now: NOON })).toEqual({ full: true, daily: true });
  });
});
