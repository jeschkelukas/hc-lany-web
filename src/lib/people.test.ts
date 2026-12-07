import { describe, expect, it } from "vitest";
import { applyPatches, CLUB_ARCHIVE, clubBornOf, seasonFile, seasonFiles } from "./season-files";
import { archiveHand, people, personByName, personBySlug } from "./people";
import type { ArchiveCompetition, ArchiveSeason } from "./schema";

const competition = (over: Partial<ArchiveCompetition> = {}): ArchiveCompetition => ({
  id: "mop", team: "HC Lány", league: "MOP", matches: [
    { date: "2010-11-07", time: "17:00", round: "1", home: "HC Lány", away: "Rakovník", score: [3, 2], scoreNote: null, venue: null },
    { date: "2010-11-14", time: "17:00", round: "2", home: "Slaný", away: "HC Lány", score: null, scoreNote: null, venue: null },
  ],
  standings: [], scoring: [], goalies: [], roster: [], staff: [{ role: "coach", name: "Jan Novák" }],
  ...over,
} as ArchiveCompetition);
const season = (competitions: ArchiveCompetition[]): ArchiveSeason => ({ id: "2010-11", label: "2010/11", competitions } as ArchiveSeason);

describe("applyPatches", () => {
  it("returns the season unchanged without patches for it", () => {
    const s = season([competition()]);
    expect(applyPatches(s, [])).toBe(s);
    expect(applyPatches(s, [{ seasonId: "2011-12", competitionId: "mop" }])).toBe(s);
  });

  it("fixes matched games, replaces lists, adds staff and marks the source", () => {
    const s = season([competition(), competition({ id: "amhl" })]);
    const out = applyPatches(s, [{
      seasonId: "2010-11", competitionId: "mop",
      matches: [{ find: { round: "2", home: "Slaný" }, set: { score: [1, 4] } }],
      goalies: [{ name: "Petr Brankář", gp: 2, ga: 3, gaa: null, so: 0 }] as ArchiveCompetition["goalies"],
      staff: [{ role: "manager", name: "Karel Dvořák" }],
      dropStandings: true,
    }]);
    const [mop, amhl] = out.competitions;
    expect(mop?.matches.map((m) => m.score)).toEqual([[3, 2], [1, 4]]);
    expect(mop?.goalies?.[0]?.name).toBe("Petr Brankář");
    expect(mop?.staff?.map((x) => x.name)).toEqual(["Jan Novák", "Karel Dvořák"]);
    expect(mop?.standings).toBeNull();
    expect(mop?.sources).toEqual([CLUB_ARCHIVE]);
    expect(amhl).toBe(s.competitions[1]);
    expect(s.competitions[0]?.matches[1]?.score).toBeNull();
  });
});

describe("season files", () => {
  it("lists archived seasons oldest first with unique ids", () => {
    const ids = seasonFiles.map((s) => s.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).toEqual([...ids].sort());
    expect(new Set(ids).size).toBe(ids.length);
    expect(seasonFile(ids[0] ?? "")?.id).toBe(ids[0]);
    expect(seasonFile("1900-01")).toBeUndefined();
    expect(clubBornOf("Nikdo Takový")).toBeNull();
  });
});

describe("archiveHand", () => {
  it("takes the most frequent stick, left on a tie", () => {
    expect(archiveHand(["L", "levá", "P"])).toBe("L");
    expect(archiveHand(["pravá", "R", "L"])).toBe("R");
    expect(archiveHand(["L", "P"])).toBe("L");
    expect(archiveHand(["?", ""])).toBeNull();
    expect(archiveHand([])).toBeNull();
  });
});

describe("people", () => {
  it("has unique slugs and names with at least two words", () => {
    expect(people.length).toBeGreaterThan(0);
    expect(new Set(people.map((p) => p.slug)).size).toBe(people.length);
    for (const p of people) {
      expect(p.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(p.name.split(" ").length).toBeGreaterThanOrEqual(2);
      expect(p.aliases).toContain(p.name);
    }
  });

  it("finds a person by slug and by any alias", () => {
    const p = people.find((x) => x.aliases.length > 1) ?? people[0]!;
    expect(personBySlug(p.slug)).toBe(p);
    for (const alias of p.aliases) expect(personByName(alias)).toBe(p);
    expect(personByName(`  ${p.name.toUpperCase()}  `)).toBe(p);
    expect(personByName(null)).toBeUndefined();
    expect(personByName("Nikdo Takový")).toBeUndefined();
  });

  it("keeps only the birth year, never a full date", () => {
    for (const p of people) if (p.born != null) expect(p.born).toBeGreaterThan(1900);
  });
});
