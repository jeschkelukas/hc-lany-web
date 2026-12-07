import { describe, expect, it } from "vitest";
import { externalSiteLabel } from "./source-label";

describe("externalSiteLabel", () => {
  it("names a site by its host without www", () => {
    expect(externalSiteLabel("https://www.eliteprospects.com/player/174064/lukas-jeschke", "cs")).toBe("eliteprospects.com");
    expect(externalSiteLabel("https://prod.hms.wootera.net/embed/games?lang=cs", "en")).toBe("prod.hms.wootera.net");
  });

  it("names the regional ČSLH stats sites by the region, in both languages", () => {
    const url = "https://stredocesky.ceskyhokej.cz/player/detail/49683";
    expect(externalSiteLabel(url, "cs")).toBe("ČSLH – Středočeský kraj");
    expect(externalSiteLabel(url, "en")).toBe("ČSLH – Central Bohemian Region");
    expect(externalSiteLabel("https://prazsky.ceskyhokej.cz/", "en")).toBe("ČSLH – Prague");
  });

  it("names league sites by the league's abbreviation", () => {
    expect(externalSiteLabel("https://rhml.cz/player/chysky-vaclav/", "cs")).toBe("RHML");
    expect(externalSiteLabel("https://www.rhml.cz/event/2526/", "en")).toBe("RHML");
  });

  it("keeps the host of the national site and of unknown subdomains", () => {
    expect(externalSiteLabel("https://www.ceskyhokej.cz/novinky", "cs")).toBe("ceskyhokej.cz");
    expect(externalSiteLabel("https://archiv.ceskyhokej.cz/", "cs")).toBe("archiv.ceskyhokej.cz");
  });
});
