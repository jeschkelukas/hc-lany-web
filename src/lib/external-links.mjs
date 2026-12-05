// External link fixes (data/manual/external-links.json): old URLs that now redirect are replaced by
// their target, hrefs that are not links at all are unlinked. Used at build time for data rendered
// by the site code, and by scripts/fix-links.mjs, which writes the fixes into the migrated files.
import data from "../../data/manual/external-links.json" with { type: "json" };

const replace = new Map(Object.entries(data.replace ?? {}));
const unlink = new Set(data.unlink ?? []);
const variants = (url) => [url, url.endsWith("/") ? url.slice(0, -1) : `${url}/`];

/** Current URL for a possibly outdated external URL (unchanged when there is no fix). */
export const fixUrl = (url) => {
  if (!url) return url;
  for (const v of variants(url)) if (replace.has(v)) return replace.get(v);
  return url;
};
export const isUnlinked = (url) => unlink.has(url);
