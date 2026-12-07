// Site label of an external source link (SourceLinks.astro): the host name without "www.", except
// for the regional ČSLH stats sites (<region>.ceskyhokej.cz), whose host names are hard to read
// ("stredocesky.ceskyhokej.cz"), so they get the association's name and the region instead.
import type { Locale } from "../i18n/routes";

const REGIONS: Record<string, { cs: string; en: string }> = {
  stredocesky: { cs: "Středočeský kraj", en: "Central Bohemian Region" },
  prazsky: { cs: "Praha", en: "Prague" },
  jihocesky: { cs: "Jihočeský kraj", en: "South Bohemian Region" },
  jihomoravsky: { cs: "Jihomoravský kraj", en: "South Moravian Region" },
  karlovarsky: { cs: "Karlovarský kraj", en: "Karlovy Vary Region" },
  kralovehradecky: { cs: "Královéhradecký kraj", en: "Hradec Králové Region" },
  liberecky: { cs: "Liberecký kraj", en: "Liberec Region" },
  moravskoslezsky: { cs: "Moravskoslezský kraj", en: "Moravian-Silesian Region" },
  olomoucky: { cs: "Olomoucký kraj", en: "Olomouc Region" },
  pardubicky: { cs: "Pardubický kraj", en: "Pardubice Region" },
  plzensky: { cs: "Plzeňský kraj", en: "Plzeň Region" },
  ustecky: { cs: "Ústecký kraj", en: "Ústí nad Labem Region" },
  vysocina: { cs: "Kraj Vysočina", en: "Vysočina Region" },
  zlinsky: { cs: "Zlínský kraj", en: "Zlín Region" },
};

/** Label of an absolute external URL in the given language. */
export const externalSiteLabel = (href: string, locale: Locale): string => {
  const host = new URL(href).hostname.replace(/^www\./, "");
  const region = /^([a-z]+)\.ceskyhokej\.cz$/.exec(host)?.[1];
  const name = region ? REGIONS[region] : undefined;
  return name ? `ČSLH – ${name[locale]}` : host;
};
