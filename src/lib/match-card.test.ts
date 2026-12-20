// Link-preview card of a match detail (src/lib/match-card.ts).
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { loadFonts, matchCard, matchCardUrl, textPath } from "./match-card";
import type { MatchView } from "./model";

describe("match card", () => {
  it("draws Czech text as clean outlines from both font subsets", () => {
    const f = loadFonts();
    for (const set of [f.display, f.displayBold, f.text]) {
      const svg = textPath(set, "HC Lány – Nové Strašecí 3:7, Zimní stadion Rakovník", 600, 100, "#fff", { size: 60 });
      expect(svg).not.toContain("NaN");
      expect(svg.length).toBeGreaterThan(5000);
    }
  });

  it("renders a 1200×630 JPEG for a played game and for an upcoming one", async () => {
    const played = {
      home: "HC Lány", away: "Nové Strašecí", competition: "BNB Cup 2. liga", round: "7. kolo", status: "played",
      score: [3, 7], result: "l", periods: [[1, 3], [0, 3], [2, 1]], date: "2026-12-18", time: "20:15", venue: "Zimní stadion Rakovník",
    } as unknown as MatchView;
    const upcoming = { ...played, status: "upcoming", score: null, result: null, periods: null, away: "Team Without Logo" } as MatchView;
    for (const m of [played, upcoming]) {
      const meta = await sharp(await matchCard(m)).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 1200, 630]);
    }
  });

  it("versions the card URL by what it shows", () => {
    const m = { slug: "2026-12-18-nove-straseci", home: "HC Lány", away: "Nové Strašecí", status: "played", score: [3, 7], periods: [[1, 3], [0, 3], [2, 1]] } as unknown as MatchView;
    const url = matchCardUrl(m);
    expect(url).toMatch(/^\/og\/zapas\/2026-12-18-nove-straseci\.jpg\?v=[0-9a-f]{10}$/);
    expect(matchCardUrl({ ...m })).toBe(url);
    expect(matchCardUrl({ ...m, score: [4, 7] } as MatchView)).not.toBe(url);
  });
});
