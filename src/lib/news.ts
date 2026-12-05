// News articles (content collection "news"), newest first, with excerpts for cards.
import { getCollection, type CollectionEntry } from "astro:content";

export type NewsEntry = CollectionEntry<"news">;
import hiddenMedia from "../../data/manual/media-hidden.json";
const hidden = new Set<string>(hiddenMedia.hide ?? []);
/** Hidden in data/manual/media-hidden.json: automatic articles about a hidden album or video. */
export const isHiddenMedia = (url: string | undefined | null) => !!url && (hidden.has(url) || hidden.has(url.replace(/^.*[?&]v=/, "")));
export const allNews: NewsEntry[] = (await getCollection("news")).filter((n) => !isHiddenMedia(n.data.auto?.url)).sort((a, b) => b.data.date.localeCompare(a.data.date) || a.id.localeCompare(b.id));

export const CATEGORY_LABEL: Record<string, string> = { "hc-lany": "HC Lány", "bnb-cup": "BNB Cup", klub: "Klub", ostatni: "Ostatní" };

/** Plain-text excerpt from the frontmatter or the first paragraph of the body. */
export const excerptOf = (entry: NewsEntry, max = 180): string => {
  if (entry.data.excerpt) return entry.data.excerpt;
  const text = (entry.body ?? "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*[#>|-].*$/gm, "")
    .replace(/[*_`]/g, "")
    .split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).find((p) => p.length > 20) ?? "";
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, "")}…` : text;
};
