// @ts-check
// When the data update runs (scripts/gate.mjs → gateReason, gateOutputs).
import { describe, expect, it } from "vitest";
import { fixture } from "./__fixtures__/index.mjs";
import { DAILY_HOUR, GAME_REFRESH_DAYS, gameDue, gateOutputs, gateReason, isDailyWindow, kickoffDate } from "./plan.mjs";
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

describe("gateOutputs", () => {
  it("runs the update for any reason and reads player pages on daily, forced and new-season runs", () => {
    expect(gateOutputs({ reason: null, force: false, now: NOON })).toEqual({ full: false, daily: false });
    expect(gateOutputs({ reason: "result A – B 1:0", force: false, now: NOON })).toEqual({ full: true, daily: false });
    expect(gateOutputs({ reason: "check failed (timeout)", force: false, now: NOON })).toEqual({ full: true, daily: false });
    expect(gateOutputs({ reason: "forced", force: true, now: NOON })).toEqual({ full: true, daily: true });
    expect(gateOutputs({ reason: "no snapshot", force: false, now: NOON })).toEqual({ full: true, daily: true });
    expect(gateOutputs({ reason: "new season", force: false, now: NOON })).toEqual({ full: true, daily: true });
    expect(gateOutputs({ reason: "daily refresh", force: false, now: new Date("2026-12-07T03:05:00Z") })).toEqual({ full: true, daily: true });
  });
});
