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
