// Ordering rules of the gallery (src/lib/gallery.ts), kept free of astro:assets so the unit tests
// can import them.
import type { Album } from "./schema";

/** Sort key: the date in the title ("Trénink 24.11.2007", "… 27.12.06") when there is one (the old
 *  website's album date is often the upload day), otherwise the album date. */
const pad = (n: string) => n.padStart(2, "0");
export const sortDate = (a: Pick<Album, "title" | "date">): string => {
  const m = /(?:^|\D)(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})(?!\d)/.exec(a.title);
  if (m && Number(m[2]) <= 12 && Number(m[1]) <= 31) return `${m[3]!.length === 2 ? `20${m[3]}` : m[3]}-${pad(m[2]!)}-${pad(m[1]!)}`;
  return a.date ?? "";
};
export const newestFirst = (a: Pick<Album, "title" | "date">, b: Pick<Album, "title" | "date">) =>
  sortDate(b).localeCompare(sortDate(a)) || a.title.localeCompare(b.title, "cs");

/** External albums and lists: newest first, then by title (descending, as the feeds list them). */
export const byDate = (a: { date?: string | null; title: string }, b: { date?: string | null; title: string }) =>
  (b.date ?? "").localeCompare(a.date ?? "") || b.title.localeCompare(a.title, "cs");

/** Link to the club's Rajče profile (the address without an album path). */
export const isProfile = (url: string) => { try { return new URL(url).pathname.replace(/\/$/, "") === ""; } catch { return false; } };

/* Videos of games. The club uploads every game as a batch of short parts ("2022 03 29 HC Lány HC
 * Mladotice 01" … "… 17") and usually adds a playlist of them later. The gallery shows one card per
 * game, not one per part, so a single game never fills the whole "latest videos" row. */
const PART_NUMBER = /[\s_-]+\d{1,3}$/;
/** Title of the game a part belongs to: the part title without its trailing number. */
export const gameTitle = (title: string): string => title.replace(PART_NUMBER, "").trim() || title.trim();
/** Comparable form of a title: no accents, case, punctuation or notes in brackets. */
const normTitle = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
/** Game day written at the start of a title ("2022 03 29 …", "2022_03_29 - …"), or null. */
export const titleDay = (title: string): string | null => {
  const m = /^(\d{4})[\s_.-](\d{2})[\s_.-](\d{2})(?!\d)/.exec(title.trim());
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[3]) >= 1 && Number(m[3]) <= 31 ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

export interface VideoGame<V, P> {
  title: string;
  /** Game day from the title, else the newest upload day. */
  date: string | null;
  /** Parts in play order (01, 02, … 10: numbers compared as numbers). */
  parts: V[];
  /** The club's playlist of this game, when there is one. */
  playlist: P | null;
}

/**
 * Videos grouped by game, newest upload first, at most `limit` games. Parts of one game share the
 * title without the part number; a title without a game day is also kept apart by upload day. A
 * playlist belongs to a game with the same title, or, failing that, to the only playlist of that day.
 */
export const videoGames = <V extends { title: string; date?: string | null }, P extends { title: string }>(videos: V[], playlists: P[], limit = 4): VideoGame<V, P>[] => {
  const groups = new Map<string, V[]>();
  for (const v of videos) {
    const base = gameTitle(v.title);
    const key = titleDay(base) ? normTitle(base) : `${normTitle(base)}|${v.date ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  const uploaded = (parts: V[]) => parts.map((p) => p.date ?? "").sort().at(-1) ?? "";
  return [...groups.values()]
    .sort((a, b) => uploaded(b).localeCompare(uploaded(a)))
    .slice(0, limit)
    .map((parts) => {
      const ordered = parts.slice().sort((x, y) => x.title.localeCompare(y.title, "cs", { numeric: true }));
      const title = gameTitle(ordered[0]!.title);
      const day = titleDay(title);
      const sameDay = day ? playlists.filter((p) => titleDay(p.title) === day) : [];
      const playlist = playlists.find((p) => normTitle(p.title) === normTitle(title)) ?? (sameDay.length === 1 ? sameDay[0]! : null);
      return { title, date: day ?? (uploaded(parts) || null), parts: ordered, playlist };
    });
};
