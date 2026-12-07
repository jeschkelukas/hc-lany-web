import { describe, expect, it } from "vitest";
import { byDate, gameTitle, isProfile, newestFirst, sortDate, titleDay, videoGames } from "./gallery-sort";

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

describe("videoGames", () => {
  const v = (title: string, date: string | null = "2022-04-01") => ({ title, date, url: `https://youtu.be/${title.replace(/\W+/g, "")}` });
  const playlist = (title: string) => ({ title, url: `https://www.youtube.com/playlist?list=${title.replace(/\W+/g, "")}` });

  it("groups the parts of one game into a single game, parts in play order", () => {
    const games = videoGames([v("2022 03 29 HC Lány HC Mladotice 10"), v("2022 03 29 HC Lány HC Mladotice 02"), v("2022 03 29 HC Lány HC Mladotice 01")], []);
    expect(games).toHaveLength(1);
    expect(games[0]!.title).toBe("2022 03 29 HC Lány HC Mladotice");
    expect(games[0]!.date).toBe("2022-03-29");
    expect(games[0]!.parts.map((p) => p.title.slice(-2))).toEqual(["01", "02", "10"]);
    expect(games[0]!.playlist).toBeNull();
  });

  it("keeps different games apart, newest upload first, at most `limit` games", () => {
    const games = videoGames([
      v("2022 03 18 HC Lány HC Rynholec 01", "2022-03-20"),
      v("2022 03 29 HC Lány HC Mladotice 01", "2022-04-01"),
      v("2022 03 18 HC Lány HC Rynholec 02", "2022-03-20"),
      v("2022 02 26 HC Lány HC SKI Čnes 01", "2022-02-27"),
    ], [], 2);
    expect(games.map((g) => [g.title, g.parts.length])).toEqual([["2022 03 29 HC Lány HC Mladotice", 1], ["2022 03 18 HC Lány HC Rynholec", 2]]);
  });

  it("finds the game's playlist by title, ignoring punctuation, accents and notes in brackets", () => {
    const lists = [playlist("2022_03_29 - HC Lány - HC Mladotice"), playlist("2021_10_22 - HC Lány - HC Mladotice (BNB Cup)"), playlist("2022_03_18 - HC Lány - HC Rynholec")];
    const games = videoGames([v("2022 03 29 HC Lany HC Mladotice 03"), v("2021 10 22 HC Lány HC Mladotice 01", "2021-10-23")], lists);
    expect(games.map((g) => g.playlist?.title)).toEqual(["2022_03_29 - HC Lány - HC Mladotice", "2021_10_22 - HC Lány - HC Mladotice (BNB Cup)"]);
  });

  it("falls back to the only playlist of the game day, but not when the day has more of them", () => {
    const games = videoGames([v("2026 01 17 Winter Classic 01")], [playlist("2026_01_17 - HC Lány - Nové Strašecí")]);
    expect(games[0]!.playlist?.title).toBe("2026_01_17 - HC Lány - Nové Strašecí");
    const two = videoGames([v("2019 03 23 Turnaj 01")], [playlist("2019_03_23 - HC Lány A - HC SKI Čnes"), playlist("2019_03_23 - HC Lány B - HC Ovce")]);
    expect(two[0]!.playlist).toBeNull();
  });

  it("keeps undated single videos apart by upload day and dates them by the upload", () => {
    const games = videoGames([v("Sestřih sezóny", "2026-04-02"), v("Sestřih sezóny", "2025-04-01"), v("Gól týdne", null)], []);
    expect(games.map((g) => [g.title, g.date])).toEqual([["Sestřih sezóny", "2026-04-02"], ["Sestřih sezóny", "2025-04-01"], ["Gól týdne", null]]);
  });

  it("reads the game day only from a valid date at the start of the title", () => {
    expect(titleDay("2022_03_29 - HC Lány")).toBe("2022-03-29");
    expect(titleDay("2022 13 29 HC Lány")).toBeNull();
    expect(titleDay("HC Lány 2022 03 29")).toBeNull();
    expect(gameTitle("2022 03 29 HC Lány HC Mladotice 09")).toBe("2022 03 29 HC Lány HC Mladotice");
    expect(gameTitle("17")).toBe("17");
  });
});
