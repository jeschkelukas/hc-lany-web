// @ts-check
import { describe, expect, it } from "vitest";
import { duplicateReason, findDuplicates, normalize, parseArticle, shingles, similarity } from "./news-duplicates.mjs";

const story = Array.from({ length: 80 }, (_, i) => `V utkání číslo ${i} jsme hráli dobře a soupeř nestačil.`).join(" ");
/** @param {Partial<import("./news-duplicates.mjs").Article> & { id: string }} a @returns {import("./news-duplicates.mjs").Article} */
const art = (a) => ({ title: "HC Lány B - HC Ski Čnes 7:2", date: "2011-04-03", body: "Branky: Švácha", team: "HC Lány B", ...a });
const report = (/** @type {string | null} */ matchDate, /** @type {[number, number]} */ score = [7, 2]) => ({ matchDate, opponent: "HC Ski Čnes", score });

describe("normalize", () => {
  it("ignores case, diacritics, dashes and the spacing of the score", () => {
    expect(normalize("HC Lány B – HC SKI Čnes 7 : 2")).toBe(normalize("HC Lany B - HC Ski Cnes 7:2"));
    expect(normalize("HC Lány B – HC SKI Čnes 7 : 2")).toBe("hc lany b hc ski cnes 7:2");
  });
});

describe("shingles / similarity", () => {
  it("compares bodies by word 3-grams, without images and link targets", () => {
    expect(similarity(shingles("a b c d"), shingles("a b c d ![x](/img.jpg)"))).toBe(1);
    expect(similarity(shingles("[a](https://x) b c d"), shingles("a b c d"))).toBe(1);
    expect(similarity(shingles("a b c d"), shingles("e f g h"))).toBe(0);
    expect(similarity(new Set(), new Set())).toBe(1);
  });
});

describe("duplicateReason", () => {
  it("finds the same article published twice on the same day", () => {
    expect(duplicateReason(art({ id: "a" }), art({ id: "b", title: "HC Lány B – HC SKI Čnes 7 : 2" }))).toBe("same date and title");
  });

  it("finds the same game reported twice under different titles", () => {
    expect(duplicateReason(art({ id: "a", report: report("2011-04-03") }), art({ id: "b", title: "Výhra nad Čnes", date: "2011-04-05", report: report("2011-04-03") })))
      .toBe("same game (date, opponent, score)");
  });

  it("finds a long text copied under another title and date", () => {
    expect(duplicateReason(art({ id: "a", body: story }), art({ id: "b", title: "Jiný titulek", date: "2011-05-01", body: `${story} AL` }))).toBe("near-identical text");
  });

  it("keeps different games with the same scoreline apart", () => {
    const a = art({ id: "a", date: "2014-12-21", report: report("2014-12-21", [5, 3]), body: "Branky: Prokop M., Máslo\n\nTřetiny: 0:2, 2:1, 2:0" });
    const b = art({ id: "b", date: "2015-11-29", report: report("2015-11-29", [5, 3]), body: "Branky: Benetka, Jirkovský D.\n\nTřetiny: 3:2, 1:1, 1:0" });
    expect(duplicateReason(a, b)).toBeNull();
    // a game without a known date is never matched by its report alone
    expect(duplicateReason(art({ id: "c", date: "2014-12-21", title: "x", report: report(null) }), art({ id: "d", date: "2015-01-01", title: "y", report: report(null) }))).toBeNull();
  });

  it("does not take short template texts for copies", () => {
    expect(duplicateReason(art({ id: "a", date: "2015-11-01", body: "Branka: Čerman\n\nTřetiny: 1:3" }), art({ id: "b", date: "2018-01-21", body: "Branka: Čerman\n\nTřetiny: 1:3" }))).toBeNull();
  });
});

describe("findDuplicates", () => {
  it("groups duplicates transitively with their reasons, ids sorted", () => {
    const groups = findDuplicates([
      art({ id: "z-copy" }),
      art({ id: "a-original", report: report("2011-04-03") }),
      art({ id: "m-third", title: "Jiný titulek", date: "2011-04-09", report: report("2011-04-03") }),
      art({ id: "other", title: "HC Lány B - HC Plastin 3:1" }),
    ]);
    expect(groups).toEqual([{ ids: ["a-original", "m-third", "z-copy"], reasons: ["same date and title", "same game (date, opponent, score)"] }]);
  });

  it("returns nothing for distinct articles", () => {
    expect(findDuplicates([art({ id: "a" }), art({ id: "b", date: "2012-01-01" })])).toEqual([]);
  });
});

describe("parseArticle", () => {
  it("reads title, date, team and report from the frontmatter", () => {
    const text = '---\ntitle: "HC Lány B - HC Ski Čnes 7:2"\ndate: "2011-04-03"\nteam: "HC Lány B"\nreport: {"matchDate":"2011-04-03","opponent":"HC Ski Čnes","score":[7,2]}\nbroken: {x\n---\nText';
    expect(parseArticle("x", text)).toEqual({ id: "x", title: "HC Lány B - HC Ski Čnes 7:2", date: "2011-04-03", body: "Text", team: "HC Lány B", report: report("2011-04-03") });
  });

  it("copes with bare values and a file without frontmatter", () => {
    expect(parseArticle("y", "---\ntitle: Bare title\ndate: 2020-01-01\n---\n")).toEqual({ id: "y", title: "Bare title", date: "2020-01-01", body: "" });
    expect(parseArticle("z", "Just text")).toEqual({ id: "z", title: "", date: "", body: "Just text" });
  });
});
