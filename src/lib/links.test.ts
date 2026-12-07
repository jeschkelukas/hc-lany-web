// Small lookups over hand-kept data files: external link fixes and club logos.
import { describe, expect, it } from "vitest";
import links from "../../data/manual/external-links.json";
import logos from "../../data/players/club-logos.json";
import { fixUrl, isUnlinked } from "./external-links.mjs";
import { clubLogo, isNhl } from "./club-logos";

describe("fixUrl", () => {
  it("passes empty values through", () => {
    expect(fixUrl(null)).toBeNull();
    expect(fixUrl(undefined)).toBeUndefined();
    expect(fixUrl("")).toBe("");
  });

  it("replaces an outdated URL by its target", () => {
    expect(fixUrl("http://destro.cz/")).toBe("https://www.destro.cz/");
  });

  it("matches with and without a trailing slash", () => {
    expect(fixUrl("http://destro.cz")).toBe("https://www.destro.cz/");
    expect(fixUrl("http://hclany.rajce.idnes.cz/HC_Lany_A_-_Sokol_Cerhovice_-_25.10.2015/")).toBe(
      "https://www.rajce.idnes.cz/hclany/album/hc-lany-a-sokol-cerhovice-25-10-2015",
    );
  });

  it("leaves unknown URLs unchanged", () => {
    expect(fixUrl("https://hclany.cz/")).toBe("https://hclany.cz/");
  });

  it("never maps a URL to an empty or relative target", () => {
    for (const target of Object.values(links.replace)) expect(target).toMatch(/^https?:\/\/\S+$/);
  });
});

describe("isUnlinked", () => {
  it("knows hrefs that are not links at all", () => {
    const [first] = links.unlink;
    expect(first).toBeDefined();
    expect(isUnlinked(first ?? "")).toBe(true);
    expect(isUnlinked("https://hclany.cz/")).toBe(false);
  });
});

describe("club logos", () => {
  it("finds the logo file of a mapped club", () => {
    const [club] = Object.keys(logos.logos);
    expect(club).toBeDefined();
    expect(clubLogo(club ?? "")).toBeTruthy();
  });

  it("has a file for every mapped club", () => {
    const missing = Object.keys(logos.logos).filter((club) => !clubLogo(club));
    expect(missing).toEqual([]);
  });

  it("returns null for a club without a logo", () => {
    expect(clubLogo("Neznámý klub")).toBeNull();
  });

  it("highlights NHL rows only", () => {
    expect(isNhl("NHL")).toBe(true);
    expect(isNhl(" NHL – play-off")).toBe(true);
    expect(isNhl("AHL")).toBe(false);
    expect(isNhl("NHLX")).toBe(false);
    expect(isNhl("Extraliga (NHL lockout)")).toBe(false);
  });
});
