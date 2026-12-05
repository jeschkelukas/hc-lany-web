// Main navigation (header, drawer). URLs are Czech without diacritics. The home page has no item:
// the logo and name in the header lead there. Past seasons (/sezony/) are linked from the footer
// footer, FOOTER_NAV) and next to the season switchers; it is not in the main menu.
type NavItem = { href: string; label: string; also?: string[] };
export const NAV: NavItem[] = [
  { href: "/zapasy/", label: "Zápasy", also: ["/zapas/"] },
  { href: "/tabulka/", label: "Tabulka" },
  { href: "/statistiky/", label: "Statistiky" },
  { href: "/soupiska/", label: "Soupiska", also: ["/hrac/"] },
  { href: "/aktuality/", label: "Aktuality" },
  { href: "/galerie/", label: "Galerie" },
  { href: "/klub/", label: "O klubu" },
];
/** Footer: the same sections plus Minulé sezóny. */
export const FOOTER_NAV: NavItem[] = [...NAV.slice(0, 3), { href: "/sezony/", label: "Minulé sezóny" }, ...NAV.slice(3)];

export const LINKS = {
  rajce: "https://hclany.rajce.idnes.cz/",
  youtube: "https://www.youtube.com/user/lomberaci/playlists",
  instagram: "https://www.instagram.com/hc.lany/",
  gamestats: "https://mini.gamestats.cz/i/bnb-cup",
  oldSite: "https://hclany.estranky.cz/",
};

/** Flip to false to remove the waving-jersey animation on the home page hero entirely. */
export const HERO_FLUTTER = true;
