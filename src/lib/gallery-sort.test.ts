import { describe, expect, it } from "vitest";
import { byDate, isProfile, newestFirst, sortDate } from "./gallery-sort";

describe("sortDate", () => {
  it("prefers the date written in the title", () => {
    expect(sortDate({ title: "Trénink 24.11.2007", date: "2007-11-25" })).toBe("2007-11-24");
    expect(sortDate({ title: "TRÉNINK-přípravka 3. 2. 2007", date: "2007-02-05" })).toBe("2007-02-03");
    expect(sortDate({ title: "Ukončení sezóny 2006/2007 (6.4.2007)", date: "2007-04-07" })).toBe("2007-04-06");
  });

  it("reads two-digit years as 20xx", () => {
    expect(sortDate({ title: "HC Lány přípravka x 5.třída PZ Kladno 27.12.06", date: "2007-01-02" })).toBe("2006-12-27");
  });

  it("falls back to the album date when the title has no valid date", () => {
    expect(sortDate({ title: "Winter Classic 2026", date: "2026-01-17" })).toBe("2026-01-17");
    expect(sortDate({ title: "Turnaj 31.13.2007", date: "2007-05-01" })).toBe("2007-05-01");
    expect(sortDate({ title: "Bez data" })).toBe("");
  });
});

describe("newestFirst", () => {
  it("sorts by date, newest first, then by title", () => {
    const albums = [
      { title: "B 1.1.2007" },
      { title: "Trénink", date: "2008-03-01" },
      { title: "A 1.1.2007" },
      { title: "Úvod" },
    ];
    expect([...albums].sort(newestFirst).map((a) => a.title)).toEqual(["Trénink", "A 1.1.2007", "B 1.1.2007", "Úvod"]);
  });
});

describe("byDate / isProfile", () => {
  it("sorts external items newest first", () => {
    const items = [{ title: "a", date: "2020-01-01" }, { title: "b", date: null }, { title: "c", date: "2022-01-01" }, { title: "d", date: "2022-01-01" }];
    expect([...items].sort(byDate).map((i) => i.title)).toEqual(["d", "c", "a", "b"]);
  });

  it("recognises the Rajče profile address", () => {
    expect(isProfile("https://hclany.rajce.idnes.cz/")).toBe(true);
    expect(isProfile("https://www.rajce.idnes.cz/hclany/album/winter-classic-2026")).toBe(false);
    expect(isProfile("není adresa")).toBe(false);
  });
});
