import { describe, expect, it } from "vitest";
import { dulKladnoGameUrl } from "./partner-sites";

describe("dulKladnoGameUrl", () => {
  it("links a game against HC Důl Kladno that has a page on hcdulkladno.cz", () => {
    expect(dulKladnoGameUrl("2014-12-07", "HC Důl Kladno", "cs")).toBe("https://hcdulkladno.cz/zapas/2014-12-07-hc-lany/");
    expect(dulKladnoGameUrl("2012-10-27", "Kladno", "en")).toBe("https://hcdulkladno.cz/en/game/2012-10-27-hc-lany/");
  });
  it("skips other opponents and dates without a page", () => {
    expect(dulKladnoGameUrl("2014-12-07", "HC Lány B", "cs")).toBeNull();
    expect(dulKladnoGameUrl("2014-12-14", "HC Důl Kladno", "cs")).toBeNull();
    expect(dulKladnoGameUrl(null, "HC Důl Kladno", "cs")).toBeNull();
  });
});
