import { describe, expect, it } from "vitest";
import { buildIdentities, cleanName, fold, levenshtein, slugify } from "./identity.mjs";

const at = (name: string, seasonId: string, source = "archive") => ({ name, seasonId, competitionId: "x", source });

describe("name helpers", () => {
  it("folds case and diacritics", () => {
    expect(fold("Štěpánovský")).toBe("stepanovsky");
    expect(slugify("Jiří Švácha ml.")).toBe("jiri-svacha-ml");
  });

  it("cleans names for display", () => {
    expect(cleanName("  jan   novák ")).toBe("Jan Novák");
    expect(cleanName("HlavatýMichal")).toBe("Hlavatý Michal");
    expect(cleanName("Jiří Švácha ML.")).toBe("Jiří Švácha ml.");
  });

  it("measures the edit distance", () => {
    expect(levenshtein("novak", "novak")).toBe(0);
    expect(levenshtein("novak", "nowak")).toBe(1);
    expect(levenshtein("mairych", "mayrich")).toBe(2);
    expect(levenshtein("", "abc")).toBe(3);
    expect(levenshtein("a", "abcdef")).toBe(3);
  });
});

describe("buildIdentities", () => {
  it("merges the same name across seasons regardless of case and diacritics", () => {
    const { people, autoMerged } = buildIdentities([at("Petr Štěpánovský", "2010-11"), at("Petr Štěpanovský", "2012-13"), at("PETR ŠTĚPÁNOVSKÝ", "2013-14")]);
    expect(people).toHaveLength(1);
    expect(people[0]?.appearances).toHaveLength(3);
    expect(autoMerged).toHaveLength(1);
    expect(autoMerged[0]?.seasons).toEqual(["2010-11", "2012-13", "2013-14"]);
  });

  it("takes the current GameStats spelling, else the latest season's", () => {
    const fromGs = buildIdentities([at("Petr Štěpanovský", "2025-26"), at("Petr Štěpánovský", "2026-27", "gamestats")]);
    expect(fromGs.people[0]?.name).toBe("Petr Štěpánovský");
    const latest = buildIdentities([at("Petr Štěpanovský", "2010-11"), at("Petr Štěpánovský", "2012-13")]);
    expect(latest.people[0]?.name).toBe("Petr Štěpánovský");
    expect(latest.people[0]?.aliases).toEqual(["Petr Štěpánovský", "Petr Štěpanovský"]);
  });

  it("never merges junior and senior, and lists the pair for review", () => {
    const { people, review } = buildIdentities([at("Jiří Švácha", "2010-11"), at("Jiří Švácha ml.", "2012-13")]);
    expect(people.map((p) => p.name)).toEqual(["Jiří Švácha", "Jiří Švácha ml."]);
    expect(review).toHaveLength(1);
    expect(review[0]?.reason).toMatch(/ml\./);
  });

  it("does not review two suffixed namesakes", () => {
    const { review } = buildIdentities([at("Jiří Švácha ml.", "2010-11"), at("Jiří Švácha st.", "2012-13")]);
    expect(review).toEqual([]);
  });

  it("lists swapped names and probable typos for review without merging", () => {
    const { people, review } = buildIdentities([
      at("Ondřej Jakub", "2010-11"), at("Jakub Ondřej", "2011-12"),
      at("Jan Mairych", "2010-11"), at("Jan Mayrich", "2011-12"),
      at("Pavel Dvořák", "2010-11"), at("Pavel Dvořáček", "2011-12"),
      at("Tomáš Novotný", "2010-11"), at("Tomás Novotný", "2011-12"),
      at("Michal Hlaváček", "2010-11"), at("Michel Hlaváček", "2011-12"),
    ]);
    expect(people).toHaveLength(9);
    const reasons = review.map((r) => `${r.names.join(" / ")}: ${r.reason}`);
    expect(reasons).toEqual(expect.arrayContaining([
      expect.stringMatching(/^Ondřej Jakub \/ Jakub Ondřej: přehozené/),
      expect.stringMatching(/^Jan Mairych \/ Jan Mayrich: příjmení se liší o dvě písmena/),
      expect.stringMatching(/^Michal Hlaváček \/ Michel Hlaváček: křestní jméno/),
    ]));
    // Diacritics are folded first: Tomáš / Tomás is the same person, merged automatically.
    expect(reasons.some((r) => r.startsWith("Tomáš"))).toBe(false);
  });

  it("applies the user's merge and separate decisions", () => {
    const appearances = [at("Jan Mairych", "2010-11"), at("Jan Mayrich", "2011-12"), at("Jiří Švácha", "2010-11"), at("Jiří Švácha ml.", "2011-12")];
    const { people, review } = buildIdentities(appearances, {
      merge: [["Jan Mairych", "Jan Mayrich"], ["Nikdo Takový", "Jan Mairych"]],
      separate: [["Jiří Švácha", "Jiří Švácha ml."]],
    });
    expect(review).toEqual([]);
    // The first name of a merge decision is the confirmed spelling, even when an older one.
    expect(people.map((p) => p.name)).toEqual(["Jan Mairych", "Jiří Švácha", "Jiří Švácha ml."]);
    expect(people[0]?.aliases).toEqual(["Jan Mairych", "Jan Mayrich"]);
  });

  it("skips single words and overlong strings, and keeps slugs unique", () => {
    const { people } = buildIdentities([at("Brankář", "2010-11"), at("x".repeat(30) + " " + "y".repeat(30), "2010-11"), at("Jan Novák", "2010-11"), at("Jan Novák ml.", "2011-12")]);
    expect(people.map((p) => p.slug)).toEqual(["jan-novak", "jan-novak-ml"]);
    const same = buildIdentities([at("Jan Novák", "2010-11"), at("Jan Novák.", "2011-12")], { separate: [["Jan Novák", "Jan Novák."]] });
    expect(same.people.map((p) => p.slug).sort()).toEqual(["jan-novak", "jan-novak-2"]);
  });
});
