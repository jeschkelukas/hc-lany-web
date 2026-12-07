import { describe, expect, it } from "vitest";
import { runInLocale } from "../i18n";
import {
  currentMatches, currentPlayers, currentStandings, formFrom, formOf, formTip, goalieLine, goalsFrom, leagueMatchesOnly,
  playerGamestatsUrl, tally,
} from "./current";
import { competitionLabel, competitionName } from "./competition";
import { orient, parsePair, resultOf } from "./model";

const goal = (score: [number, number], extra: Record<string, unknown> = {}) => ({ type: "goal", score, time: "05:00", period: 0, ...extra });

describe("goalsFrom", () => {
  it("returns null without events", () => {
    expect(goalsFrom(undefined, "home", null)).toBeNull();
    expect(goalsFrom([], "home", null)).toBeNull();
  });

  it("derives the side from the running score and flips names", () => {
    const goals = goalsFrom([
      goal([1, 0], { scorer: "#12 Jeschke Lukáš", assists: ["#4 Hořejší Milan", "Švácha Jiří"] }),
      { type: "Trest", score: null, time: "06:00" },
      goal([1, 1], { time: "23:46", period: 1, scorer: "Šíma Kuba" }),
    ], "home", null);
    expect(goals).toEqual([
      { period: 0, time: "5:00", clock: "05:00", side: "home", ours: true, score: [1, 0], scorer: "Lukáš Jeschke", assists: ["Milan Hořejší", "Jiří Švácha"] },
      { period: 1, time: "8:46", clock: "23:46", side: "away", ours: false, score: [1, 1], scorer: "Kuba Šíma", assists: [] },
    ]);
  });

  it("takes periods from the hand-entered period scores when GameStats has none", () => {
    const events = [goal([1, 0], { period: null }), goal([1, 1], { period: null }), goal([2, 1], { period: null })];
    const goals = goalsFrom(events, "away", [[1, 0], [0, 0], [1, 1]]);
    expect(goals?.map((g) => g.period)).toEqual([0, 2, 2]);
    expect(goals?.map((g) => g.ours)).toEqual([false, true, false]);
  });

  it("falls back to the 15-minute clock when the hand-entered periods do not add up", () => {
    const events = [goal([1, 0], { period: null, time: "03:00" }), goal([2, 0], { period: null, time: "31:10" })];
    expect(goalsFrom(events, "home", [[1, 0], [0, 0], [0, 0]])?.map((g) => [g.period, g.time])).toEqual([[0, "3:00"], [2, "1:10"]]);
  });

  it("tallies goals per period", () => {
    const goals = goalsFrom([goal([1, 0]), goal([1, 1], { period: 1 }), goal([2, 1], { period: 2 }), goal([3, 1], { period: 2 }), goal([3, 2], { period: 3 })], "home", null);
    expect(tally(goals ?? [])).toEqual([[1, 0], [0, 1], [2, 0]]);
  });
});

describe("formFrom / formTip", () => {
  const matches = [
    { kickoff: "2026-11-13 20:15", home: "HC Lány", away: "Kralovice 1944", score: [4, 6] as [number, number] },
    { kickoff: "2026-11-16 21:45", home: "Sýkořice", away: "HC Lány", score: [5, 2] as [number, number] },
    { kickoff: "2026-11-20 21:50", home: "Mladotice", away: "HC Lány", score: [1, 10] as [number, number] },
    { kickoff: "2026-11-21 20:00", home: "Mladotice", away: "Old Stars", score: [3, 3] as [number, number] },
    { kickoff: "2026-12-11 20:15", home: "HC Lány", away: "Old Stars", score: null },
    { kickoff: null, home: "HC Lány", away: "Rynholec", score: [1, 0] as [number, number] },
  ];

  it("lists played games newest first from the team's point of view", () => {
    expect(formFrom(matches, "HC Lány")).toEqual([
      { result: "w", opponent: "Mladotice", score: [10, 1], home: false, date: "2026-11-20", href: "/zapas/2026-11-20-mladotice/" },
      { result: "l", opponent: "Sýkořice", score: [2, 5], home: false, date: "2026-11-16", href: "/zapas/2026-11-16-sykorice/" },
      { result: "l", opponent: "Kralovice 1944", score: [4, 6], home: true, date: "2026-11-13", href: "/zapas/2026-11-13-kralovice-1944/" },
    ]);
  });

  it("links only our games and limits the count", () => {
    const form = formFrom(matches, "Mladotice", 1);
    expect(form).toEqual([{ result: "d", opponent: "Old Stars", score: [3, 3], home: true, date: "2026-11-21", href: null }]);
  });

  it("writes the tooltip in home–away order", () => {
    const [away, , home] = formFrom(matches, "HC Lány");
    expect(formTip(away!, "HC Lány", (d) => `[${d}]`)).toBe("1:10 (Mladotice – HC Lány)\n[2026-11-20]");
    expect(formTip(home!, "HC Lány", (d) => d)).toBe("4:6 (HC Lány – Kralovice 1944)\n2026-11-13");
    expect(formTip({ ...home!, date: null }, "HC Lány", (d) => d)).toBe("4:6 (HC Lány – Kralovice 1944)");
  });
});

describe("model helpers", () => {
  it("computes the result from our side", () => {
    expect(resultOf([3, 1], "home")).toBe("w");
    expect(resultOf([3, 1], "away")).toBe("l");
    expect(resultOf([2, 2], "away")).toBe("d");
    expect(resultOf(null, "home")).toBeNull();
    expect(resultOf([1, 0], null)).toBeNull();
  });

  it("orients Lány-first pairs and parses '3:2'", () => {
    expect(orient([3, 2], "away")).toEqual([2, 3]);
    expect(orient([3, 2], "home")).toEqual([3, 2]);
    expect(parsePair(" 3 : 2 ")).toEqual([3, 2]);
    expect(parsePair("3-2")).toBeNull();
    expect(parsePair(null)).toBeNull();
  });
});

describe("competition names", () => {
  it("turns league names into display names without the season", () => {
    expect(competitionName("2. liga 2026/27")).toBe("BNB Cup 2. liga");
    expect(competitionName("1. liga 2023/24")).toBe("BNB Cup 1. liga");
    expect(competitionName("BNB Cup Rakovník", "HC Lány", "2022-23")).toBe("BNB Cup 1. liga");
    expect(competitionName("BNB Cup Rakovník", "HC Lány", "2021-22")).toBe("BNB Cup 2. liga");
    expect(competitionName("BNB Cup Rakovník", "HC Lány", "2019-20")).toBe("BNB Cup");
    expect(competitionName("AMHL 2010-11")).toBe("AMHL Slaný");
    expect(competitionName("MOP dorostu")).toBe("Meziokresní přebor dorostu");
    expect(competitionName("MOP", "HC Lány dorost")).toBe("Meziokresní přebor dorostu");
    expect(competitionName("MOP", "HC Lány žáci")).toBe("Meziokresní přebor žáků");
    expect(competitionName("Meziokresní přebor", "HC Lány")).toBe("Meziokresní přebor mužů");
    expect(competitionName(null, "HC Lány B")).toBe("HC Lány B");
    expect(competitionName("Zimní turnaj")).toBe("Zimní turnaj");
  });

  it("prefixes other teams of the club", () => {
    expect(competitionLabel("AMHL", "HC Lány B")).toBe("HC Lány B · AMHL Slaný");
    expect(competitionLabel("AMHL", "HC Lány")).toBe("AMHL Slaný");
    expect(competitionLabel(null, "HC Lány B")).toBe("HC Lány B");
  });
});

// The committed snapshot (data/gamestats/snapshot.json) as the site reads it: invariants that must
// hold for any snapshot the data update can write.
describe("current season from the snapshot", () => {
  it("lists games in date order with unique keys and slugs", () => {
    const keys = currentMatches.map((m) => `${m.date ?? "9"} ${m.time ?? ""}`);
    expect(keys).toEqual([...keys].sort());
    expect(new Set(currentMatches.map((m) => m.key)).size).toBe(currentMatches.length);
    const slugs = currentMatches.map((m) => m.slug).filter(Boolean);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("gives every played league game a result that matches its score", () => {
    for (const m of leagueMatchesOnly.filter((x) => x.status === "played")) {
      expect(m.result).toBe(resultOf(m.score, m.ours));
      if (m.goals && m.score && !m.periodsEstimated) expect(m.goals.length).toBeLessThanOrEqual(m.score[0] + m.score[1]);
    }
  });

  it("builds the standings with form of at most five games", () => {
    for (const row of currentStandings) {
      expect(row.form.length).toBeLessThanOrEqual(5);
      expect(row.form).toEqual(formOf(row.team));
    }
    expect(currentStandings.filter((r) => r.ours).length).toBeLessThanOrEqual(1);
  });

  it("gives players numbers that add up", () => {
    for (const p of currentPlayers) {
      expect(p.pts).toBeGreaterThanOrEqual(0);
      expect(p.name.split(" ").length).toBeGreaterThanOrEqual(1);
      if (p.goalie) expect(p.goalie.w + p.goalie.d + p.goalie.l).toBe(p.goalie.gp);
    }
  });

  it("writes the goalie line and the GameStats player link", () => {
    expect(goalieLine({ ga: 3, avg: 2.5, gp: 2 })).toContain("2,50");
    expect(runInLocale("en", () => goalieLine({ ga: 3, avg: 2.5, gp: 2 }))).toContain("2.50");
    expect(playerGamestatsUrl("abc")).toBe("https://mini.gamestats.cz/i/bnb-cup/players/abc");
    expect(playerGamestatsUrl(null)).toBeNull();
  });
});
