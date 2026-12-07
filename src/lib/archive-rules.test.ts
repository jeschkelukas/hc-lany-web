import { describe, expect, it } from "vitest";
import { groupOf, isOurs, isOursIn, mergeTables, reportFits, sameTable, squadOf, stems, summarize, toStandings } from "./archive-rules";
import type { MatchView } from "./model";
import type { StandingRow } from "./current";

const match = (over: Partial<MatchView>): MatchView => ({
  key: "k", slug: null, seasonId: "2015-16", competitionId: "c", competition: "MOP", team: "HC Lány", date: "2015-11-15", time: null,
  planned: null, round: null, home: "HC Lány", away: "TJ Slavoj Obecnice", ours: "home", opponent: "TJ Slavoj Obecnice", score: [5, 2],
  scoreNote: null, status: "played", result: "w", liveNote: null, exhibition: null, venue: null, periods: null, periodsEstimated: false,
  penalties: null, notes: [], goals: null, lineups: null, scorers: [], gamestatsUrl: null, reportSlug: null, report: null, source: "archive",
  ...over,
});
const standing = (team: string, over: Partial<StandingRow> = {}): StandingRow => ({
  rank: 1, team, gp: 10, w: 6, otw: 1, d: 1, otl: 1, l: 1, gf: 40, ga: 20, pts: 21, scoreText: "40:20", form: [], logo: null, ours: false, ...over,
});

describe("our teams", () => {
  it("recognises the club's names", () => {
    for (const name of ["HC Lány", "HC LÁNY", "HC Lány B", "Lány A", "HC Lány dorost"]) expect(isOurs(name)).toBe(true);
    for (const name of ["Lánská Lhota", "SK Lány nad Labem", "Old Stars"]) expect(isOurs(name)).toBe(false);
  });

  it("tells A, B and youth teams apart", () => {
    expect(squadOf("HC Lány")).toBe("A");
    expect(squadOf("HC Lány B")).toBe("B");
    expect(squadOf("HC Lány dorost")).toBe("dorost");
    expect(squadOf("HC Lány žáci")).toBe("žáci");
    expect(isOursIn("HC Lány B", "HC Lány B")).toBe(true);
    expect(isOursIn("HC Lány", "HC Lány B")).toBe(false);
  });

  it("groups roster positions", () => {
    expect(groupOf("Brankář")).toBe("goalies");
    expect(groupOf("gólman")).toBe("goalies");
    expect(groupOf("Obránce")).toBe("defense");
    expect(groupOf("útočník")).toBe("forwards");
    expect(groupOf("trenér")).toBe("other");
    expect(groupOf(null)).toBe("other");
  });
});

describe("toStandings", () => {
  const row = (team: string) => ({ rank: null, team, gp: 2, w: 1, d: 0, l: 1, gf: 5, ga: null, pts: 2, raw: {} });

  it("marks our single row whatever its name and counts ranks", () => {
    const rows = toStandings({ team: "HC Lány B", standings: [row("Old Stars"), row("HC LÁNY")] });
    expect(rows.map((r) => [r.rank, r.team, r.ours, r.scoreText])).toEqual([[1, "Old Stars", false, "–"], [2, "HC Lány B", true, "–"]]);
  });

  it("tells our teams apart when both are in one table", () => {
    const rows = toStandings({ team: "HC Lány A", standings: [row("HC Lány B"), { ...row("HC Lány A"), ga: 3 }] });
    expect(rows.map((r) => [r.team, r.ours, r.scoreText])).toEqual([["HC Lány B", false, "–"], ["HC Lány", true, "5:3"]]);
  });

  it("returns no rows without a table", () => {
    expect(toStandings({ team: "HC Lány", standings: null })).toEqual([]);
  });
});

describe("reportFits", () => {
  const report = (over: Record<string, unknown> = {}, date = "2015-11-16") =>
    ({ data: { date, report: { score: [5, 2], opponent: "Obecnice", matchDate: null, ...over } } });

  it("pairs a report by score, opponent stem and publish date", () => {
    expect(stems("TJ Slavoj Obecnice")).toEqual(["slavo", "obecn"]);
    expect(reportFits(report(), match({}))).toBe(true);
  });

  it("reads the score Lány-first", () => {
    expect(reportFits(report(), match({ home: "TJ Slavoj Obecnice", away: "HC Lány", ours: "away", score: [2, 5] }))).toBe(true);
    expect(reportFits(report(), match({ score: [2, 5] }))).toBe(false);
  });

  it("needs the opponent and a plausible date", () => {
    expect(reportFits(report({ opponent: "Rynholec" }), match({}))).toBe(false);
    expect(reportFits(report({}, "2015-12-20"), match({}))).toBe(false);
    expect(reportFits(report({}, "2015-11-13"), match({}))).toBe(false);
    expect(reportFits(report({}, "2015-11-14"), match({}))).toBe(true);
  });

  it("prefers the stated match date", () => {
    expect(reportFits(report({ matchDate: "2015-11-15" }, "2016-01-30"), match({}))).toBe(true);
    expect(reportFits(report({ matchDate: "2015-11-14" }), match({}))).toBe(false);
  });

  it("never pairs without a report, score, side or date", () => {
    expect(reportFits({ data: { date: "2015-11-16", report: null } }, match({}))).toBe(false);
    expect(reportFits(report(), match({ score: null }))).toBe(false);
    expect(reportFits(report(), match({ ours: null }))).toBe(false);
    expect(reportFits(report(), match({ date: null }))).toBe(false);
  });
});

describe("summarize", () => {
  it("takes the record from our table row, with overtime wins and losses counted in", () => {
    const s = summarize({ id: "c", label: "MOP", team: "HC Lány", standings: [standing("Old Stars"), standing("HC Lány", { rank: 2, ours: true })], matches: [] }, true);
    expect(s).toMatchObject({ place: 2, teams: 2, w: 7, d: 1, l: 2, games: 10, gf: 40, ga: 20, pts: 21, hasTable: true, final: true });
  });

  it("counts the games when there is no table", () => {
    const s = summarize({
      id: "c", label: "MOP", team: "HC Lány", standings: [],
      matches: [match({}), match({ home: "X", away: "HC Lány", ours: "away", score: [3, 3], result: "d" }), match({ score: [0, 1], result: "l" }), match({ result: null, score: null })],
    }, false);
    expect(s).toMatchObject({ place: null, teams: null, w: 1, d: 1, l: 1, games: 3, gf: 8, ga: 6, pts: null, hasTable: false, final: false });
  });

  it("has no goals without games", () => {
    expect(summarize({ id: "c", label: "MOP", team: "HC Lány", standings: [], matches: [] }, true)).toMatchObject({ games: 0, gf: null, ga: null });
  });

  it("falls back to the games when our row has no record", () => {
    const s = summarize({ id: "c", label: "MOP", team: "HC Lány", standings: [standing("HC Lány", { ours: true, w: null })], matches: [match({})] }, true);
    expect(s).toMatchObject({ place: 1, w: 1, games: 1, gf: 5, ga: 2, hasTable: true });
  });
});

describe("tables shared by A and B", () => {
  const row = (team: string, pts: number, ours = false): StandingRow => ({
    rank: null, team, gp: 12, w: 1, otw: null, d: 0, otl: null, l: 1, gf: pts, ga: 1, pts, scoreText: "", form: [], logo: null, ours,
  });
  const a = [row("HC Ovce", 19), row("HC Lány", 12, true), row("HC Lány B", 4)];
  const b = [row("HC Ovce", 19), row("HC Lány A", 12), row("HC Lány B", 4, true)];

  it("recognises one table seen from both teams and merges it", () => {
    expect(sameTable(a, b)).toBe(true);
    expect(mergeTables([a, b]).map((r) => [r.team, r.ours])).toEqual([["HC Ovce", false], ["HC Lány A", true], ["HC Lány B", true]]);
  });

  it("keeps different tables apart", () => {
    expect(sameTable(a, [row("HC Ovce", 19), row("HC Lány A", 13), row("HC Lány B", 4, true)])).toBe(false);
    expect(sameTable(a, [row("HC Rowing", 19), row("HC Lány A", 12), row("HC Lány B", 4, true)])).toBe(false);
    expect(sameTable([], [])).toBe(false);
  });
});
