// @ts-check
// Rules of scripts/data-changed.mjs: commit only when the data really changed.
import { describe, expect, it } from "vitest";
import { changedFiles, snapshotChanged, withoutStamps } from "./changes.mjs";

const snapshot = (/** @type {Record<string, unknown>} */ over = {}) => ({
  league: "2. liga 2026/27", updatedAt: "2026-12-05T21:55:24.008Z", schedule: { matches: [{ kickoff: "2026-12-04 21:50", score: [3, 13] }] }, ...over,
});

describe("snapshotChanged", () => {
  it("ignores a new run time", () => {
    expect(snapshotChanged(snapshot(), snapshot({ updatedAt: "2026-12-06T22:07:46.540Z" }))).toBe(false);
  });

  it("ignores the check time of re-read match pages", () => {
    // The data commit of 6 Dec 2026 (66d98b9) changed nothing but these two kinds of stamps.
    const before = snapshot({ matchGames: { "2026-12-04-rynholec": { periods: [[1, 5]], checkedAt: "2026-12-05T21:55:24.008Z" } } });
    const after = snapshot({ updatedAt: "2026-12-06T22:07:46.540Z", matchGames: { "2026-12-04-rynholec": { periods: [[1, 5]], checkedAt: "2026-12-06T22:07:46.540Z" } } });
    expect(snapshotChanged(before, after)).toBe(false);
    const corrected = snapshot({ matchGames: { "2026-12-04-rynholec": { periods: [[1, 6]], checkedAt: "2026-12-06T22:07:46.540Z" } } });
    expect(snapshotChanged(before, corrected)).toBe(true);
  });

  it("sees a real change", () => {
    expect(snapshotChanged(snapshot(), snapshot({ schedule: { matches: [{ kickoff: "2026-12-04 21:50", score: [3, 12] }] } }))).toBe(true);
    expect(snapshotChanged(snapshot(), snapshot({ league: "2. liga 2027/28" }))).toBe(true);
  });

  it("counts a snapshot without a committed version as changed", () => {
    expect(snapshotChanged(null, snapshot())).toBe(true);
  });

  it("drops the run time at any depth", () => {
    expect(withoutStamps({ a: 1, updatedAt: "x", b: { updatedAt: "y", c: 2 } })).toBe('{"a":1,"b":{"c":2}}');
  });
});

describe("changedFiles", () => {
  it("reads paths from git status --porcelain", () => {
    expect(changedFiles(" M data/gamestats/snapshot.json\n?? src/assets/gamestats/players/a.webp\nA  src/content/news/x.md\n")).toEqual([
      "data/gamestats/snapshot.json", "src/assets/gamestats/players/a.webp", "src/content/news/x.md",
    ]);
    expect(changedFiles("")).toEqual([]);
  });
});
