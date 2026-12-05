// Main navigation (header, drawer, footer). URLs are Czech without diacritics.
export const NAV: { href: string; label: string; also?: string[] }[] = [
  { href: "/", label: "Úvod" },
  { href: "/zapasy/", label: "Zápasy", also: ["/zapas/"] },
  { href: "/tabulka/", label: "Tabulka" },
  { href: "/statistiky/", label: "Statistiky" },
  { href: "/tym/", label: "Tým", also: ["/hrac/"] },
  { href: "/novinky/", label: "Novinky" },
  { href: "/archiv/", label: "Archiv" },
  { href: "/klub/", label: "Klub" },
  { href: "/galerie/", label: "Galerie" },
];

export const LINKS = {
  rajce: "https://hclany.rajce.idnes.cz/",
  youtube: "https://www.youtube.com/user/lomberaci/playlists",
  gamestats: "https://mini.gamestats.cz/i/bnb-cup",
  oldSite: "https://hclany.estranky.cz/",
};

/** Flip to false to remove the waving-jersey animation on the home page hero entirely. */
export const HERO_FLUTTER = true;
