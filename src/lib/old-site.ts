// The old club website (hclany.estranky.cz) is replaced by this site and will be switched off, so the
// site never links to it. localHref() maps an old address to the page that replaced it
// (data/old-site-map.json, built by scripts/old-site-map.mjs) and returns null when there is none;
// any other link is returned unchanged.
import map from "../../data/old-site-map.json";

const MAP: Record<string, string> = map;
const oldKey = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();
export const isOldSite = (url: string) => /^https?:\/\/(www\.)?hclany\.estranky\.cz/i.test(url);
export const isExternal = (href: string) => /^https?:\/\//i.test(href);

export const localHref = (url: string | null | undefined): string | null => {
  if (!url) return null;
  if (!isOldSite(url)) return url;
  const key = oldKey(url);
  // A single photo page (…/fotoalbum/<album>/<photo>.html) leads to its album; any other page
  // without a copy has none (cutting its file name off could land on the home page).
  const album = /\/fotoalbum\/.+\.html$/.test(key) ? MAP[key.replace(/\/[^/]+\.html$/, "")] : undefined;
  return MAP[key] ?? album ?? null;
};

const URL_RE = /https?:\/\/[^\s,)]+/g;
/**
 * Splits a plain-text note at web addresses so they can be rendered as links ({ href }). Old-site
 * addresses lead to their local copy; those without one are dropped together with their brackets or
 * trailing comma. A full stop, colon or semicolon at the end belongs to the sentence, not the address.
 */
export const noteParts = (text: string): Array<string | { href: string }> => {
  const cleaned = text
    .replace(/\s*\((https?:\/\/[^\s,)]+)\)/g, (m, url: string) => (isOldSite(url) && !localHref(url) ? "" : m))
    .replace(/(https?:\/\/[^\s,)]+),\s*/g, (m, url: string) => (isOldSite(url) && !localHref(url) ? "" : m));
  const parts: Array<string | { href: string }> = [];
  let last = 0;
  for (const m of cleaned.matchAll(URL_RE)) {
    const url = m[0].replace(/[.:;]+$/, "");
    const href = localHref(url);
    parts.push(cleaned.slice(last, m.index));
    if (href) parts.push({ href });
    last = m.index + url.length;
  }
  parts.push(cleaned.slice(last));
  return parts.filter((p) => p !== "");
};
