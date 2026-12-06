// Club logos for the outside-club career rows (data/players/club-logos.json → src/assets/clubs/).
// Both are optional: a club without a logo simply shows its name.
import type { ImageMetadata } from "astro";

const mapFiles = import.meta.glob<{ default: { logos?: Record<string, { file: string; source?: string }> } }>("../../data/players/club-logos.json", { eager: true });
const logoMap = Object.values(mapFiles)[0]?.default.logos ?? {};
const assets = import.meta.glob<{ default: ImageMetadata }>("../assets/clubs/*.{svg,png,jpg,jpeg,webp}", { eager: true });
const byFile = new Map(Object.entries(assets).map(([path, m]) => [path.split("/").at(-1)!, m.default]));

export const clubLogo = (club: string): ImageMetadata | null => {
  const entry = logoMap[club];
  return entry ? byFile.get(entry.file) ?? null : null;
};

/** NHL rows get a stronger highlight (regular season and play-off). */
export const isNhl = (league: string) => /^NHL\b/.test(league.trim());
