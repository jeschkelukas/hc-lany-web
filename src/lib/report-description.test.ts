import { describe, expect, it } from "vitest";
import { plainText, repeatsTitle, reportDescription, scorerTally, SCORE_TITLE, type ReportFacts } from "./report-description";

const kladno: ReportFacts = {
  competition: "BNB Cup 2. liga", date: "2010-01-12", home: "HC Lány", away: "Team Kladno", score: [2, 7],
  scorers: ["Novák", "Svoboda", "Novák"], periods: [[1, 2], [0, 3], [1, 2]],
};

describe("SCORE_TITLE / plainText", () => {
  it("reads teams and score from a report title", () => {
    expect(SCORE_TITLE.exec("HC Lány - Team Kladno 2 : 7")?.slice(1, 5)).toEqual(["HC Lány", "Team Kladno", "2", "7"]);
    expect(SCORE_TITLE.test("Trénink 9.10.2021")).toBe(false);
  });

  it("strips Markdown emphasis and extra spaces", () => {
    expect(plainText("**HC Lány - Team Kladno**  2 : 7\n")).toBe("HC Lány - Team Kladno 2 : 7");
  });
});

describe("repeatsTitle", () => {
  it("is true for an empty perex, the title itself or a bare scoreline", () => {
    expect(repeatsTitle("", "HC Lány - Team Kladno 2 : 7", "cs")).toBe(true);
    expect(repeatsTitle(undefined, "x", "cs")).toBe(true);
    expect(repeatsTitle("**HC Lány - Team Kladno 2:7**", "HC Lány - Team Kladno 2 : 7", "cs")).toBe(true);
    expect(repeatsTitle("Lány x Rynholec 4 : 4", "Report", "cs")).toBe(true);
  });

  it("accepts a short translated scoreline only on English pages", () => {
    expect(repeatsTitle("Lány beat Kladno 7:2", "Lány – Kladno", "en")).toBe(true);
    expect(repeatsTitle("Lány beat Kladno 7:2", "Lány – Kladno", "cs")).toBe(false);
  });

  it("is false for a real perex", () => {
    expect(repeatsTitle("Po dlouhé pauze jsme se vrátili na led a odvezli si body z Kladna.", "HC Lány - Team Kladno 2 : 7", "cs")).toBe(false);
  });
});

describe("scorerTally", () => {
  it("counts goals per scorer in order of the first goal", () => {
    expect(scorerTally(["Novák", "Svoboda", "Novák"])).toEqual(["Novák 2×", "Svoboda"]);
    expect(scorerTally([])).toEqual([]);
  });
});

describe("reportDescription", () => {
  it("words competition, date, score and scorers in Czech and English", () => {
    expect(reportDescription(kladno, "cs")).toBe("BNB Cup 2. liga, 12. 1. 2010: HC Lány – Team Kladno 2:7. Branky: Novák 2×, Svoboda.");
    expect(reportDescription(kladno, "en")).toBe("BNB Cup 2. liga, 12 Jan 2010: HC Lány – Team Kladno 2:7. Goals: Novák 2×, Svoboda.");
  });

  it("adds the score note (forfeit, overtime) without doubling its full stop", () => {
    expect(reportDescription({ ...kladno, score: [0, 5], scoreNote: "kont.", scorers: [] }, "cs")).toBe("BNB Cup 2. liga, 12. 1. 2010: HC Lány – Team Kladno 0:5 kont. Třetiny: 1:2, 0:3, 1:2.");
    expect(reportDescription({ ...kladno, scoreNote: "OT", periods: null, scorers: [] }, "en")).toBe("BNB Cup 2. liga, 12 Jan 2010: HC Lány – Team Kladno 2:7 OT.");
  });

  it("does not double the full stop after an abbreviated name", () => {
    expect(reportDescription({ ...kladno, scorers: ["Novák", "Lomberský T."] }, "cs")).toBe("BNB Cup 2. liga, 12. 1. 2010: HC Lány – Team Kladno 2:7. Branky: Novák, Lomberský T.");
  });

  it("gives the periods when there are no scorers", () => {
    expect(reportDescription({ ...kladno, scorers: [] }, "cs")).toBe("BNB Cup 2. liga, 12. 1. 2010: HC Lány – Team Kladno 2:7. Třetiny: 1:2, 0:3, 1:2.");
    expect(reportDescription({ ...kladno, scorers: [], competition: null }, "en")).toBe("12 Jan 2010: HC Lány – Team Kladno 2:7. Periods: 1:2, 0:3, 1:2.");
  });

  it("keeps the context alone when there are neither scorers nor periods", () => {
    expect(reportDescription({ ...kladno, scorers: [], periods: null }, "cs")).toBe("BNB Cup 2. liga, 12. 1. 2010: HC Lány – Team Kladno 2:7.");
  });

  it("is null when the game data adds nothing to the scoreline", () => {
    expect(reportDescription({ ...kladno, competition: null, date: null, scorers: [], periods: null }, "cs")).toBeNull();
    expect(reportDescription({ ...kladno, competition: null, date: null, scorers: [] }, "cs")).not.toBeNull();
  });

  it("stays within the limit, cut between names with an ellipsis", () => {
    const many = { ...kladno, scorers: ["Jirkovský D.", "Köhler", "Köhler", "Köhler", "Švácha", "Taraba", "Lomberský A.", "Lomberský T.", "Hořejší", "Braun", "Novotný", "Dvořák", "Procházka", "Kučera", "Veselý"] };
    const text = reportDescription(many, "cs")!;
    expect(text.length).toBeLessThanOrEqual(160);
    expect(text).toMatch(/^BNB Cup 2\. liga, 12\. 1\. 2010: HC Lány – Team Kladno 2:7\. Branky: Jirkovský D\., Köhler 3×, .+, …$/);
    expect(reportDescription(many, "cs", 80)).toBe("BNB Cup 2. liga, 12. 1. 2010: HC Lány – Team Kladno 2:7. Branky: Jirkovský D., …");
  });

  it("falls back to the bare context or null when not even one name fits", () => {
    expect(reportDescription(kladno, "cs", 70)).toBe("BNB Cup 2. liga, 12. 1. 2010: HC Lány – Team Kladno 2:7.");
    expect(reportDescription(kladno, "cs", 30)).toBeNull();
    expect(reportDescription({ ...kladno, scorers: [], periods: null }, "cs", 30)).toBeNull();
  });
});
