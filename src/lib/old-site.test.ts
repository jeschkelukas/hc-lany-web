import { describe, expect, it } from "vitest";
import { isExternal, isOldSite, localHref, noteParts } from "./old-site";

const ALBUM = "http://hclany.estranky.cz/fotoalbum/hc-lany---zaci/hc-lany---pripravka";

describe("isOldSite / isExternal", () => {
  it("recognises the old website with or without www and https", () => {
    expect(isOldSite("http://hclany.estranky.cz/")).toBe(true);
    expect(isOldSite("https://www.hclany.estranky.cz/clanky/x.html")).toBe(true);
    expect(isOldSite("HTTP://HCLANY.ESTRANKY.CZ")).toBe(true);
    expect(isOldSite("https://hclany.cz/")).toBe(false);
    expect(isOldSite("/galerie/")).toBe(false);
  });

  it("tells external links from internal ones", () => {
    expect(isExternal("https://mini.gamestats.cz")).toBe(true);
    expect(isExternal("/zapasy/")).toBe(false);
    expect(isExternal("mailto:x@y.cz")).toBe(false);
  });
});

describe("localHref", () => {
  it("passes empty and foreign links through", () => {
    expect(localHref(null)).toBeNull();
    expect(localHref(undefined)).toBeNull();
    expect(localHref("")).toBeNull();
    expect(localHref("https://www.rajce.idnes.cz/hclany/")).toBe("https://www.rajce.idnes.cz/hclany/");
  });

  it("maps an old address to the page that replaced it", () => {
    expect(localHref("http://hclany.estranky.cz/")).toBe("/");
    expect(localHref(ALBUM)).toBe("/galerie/hc-lany-pripravka/");
  });

  it("ignores www, case, a trailing slash, the query and the fragment", () => {
    expect(localHref(`${ALBUM.replace("http://", "https://www.")}/?page=2#top`)).toBe("/galerie/hc-lany-pripravka/");
    expect(localHref(ALBUM.toUpperCase().replace("HTTP://", "http://"))).toBe("/galerie/hc-lany-pripravka/");
  });

  it("leads a single photo page to its album", () => {
    expect(localHref(`${ALBUM}/fotka-1.html`)).toBe("/galerie/hc-lany-pripravka/");
  });

  it("returns null for old pages without a replacement", () => {
    expect(localHref("http://hclany.estranky.cz/neexistuje/nic.html")).toBeNull();
    // Not the home page: only photo pages fall back to the folder they are in.
    expect(localHref("http://hclany.estranky.cz/clanek-ktery-uz-neni.html")).toBeNull();
    expect(noteParts("Report (http://hclany.estranky.cz/clanek-ktery-uz-neni.html) byl smazán")).toEqual(["Report byl smazán"]);
  });
});

describe("noteParts", () => {
  it("keeps plain text as it is", () => {
    expect(noteParts("Zápas se nehrál.")).toEqual(["Zápas se nehrál."]);
  });

  it("turns old addresses with a local copy into links", () => {
    expect(noteParts(`Fotky: ${ALBUM} a další`)).toEqual(["Fotky: ", { href: "/galerie/hc-lany-pripravka/" }, " a další"]);
  });

  it("drops old addresses without a copy together with their brackets or comma", () => {
    expect(noteParts("Report (http://hclany.estranky.cz/clanky/neni.html) byl smazán")).toEqual(["Report byl smazán"]);
    expect(noteParts("viz http://hclany.estranky.cz/clanky/neni.html, dále text")).toEqual(["viz dále text"]);
  });

  it("turns other addresses into links, leaving sentence punctuation outside", () => {
    expect(noteParts("Video (https://youtu.be/x)")).toEqual(["Video (", { href: "https://youtu.be/x" }, ")"]);
    expect(noteParts("Tabulka: https://amhl.info/t.html. Dále")).toEqual(["Tabulka: ", { href: "https://amhl.info/t.html" }, ". Dále"]);
    expect(noteParts("archiv: https://web.archive.org/web/1/http://www.amhl.info:80/amhl.php?).")).toEqual(["archiv: ", { href: "https://web.archive.org/web/1/http://www.amhl.info:80/amhl.php?" }, ")."]);
  });
});
