// News articles (content collection "news"), newest first, with excerpts for cards.
import { getCollection, type CollectionEntry } from "astro:content";

export type NewsEntry = CollectionEntry<"news">;
export const allNews: NewsEntry[] = (await getCollection("news")).sort((a, b) => b.data.date.localeCompare(a.data.date) || a.id.localeCompare(b.id));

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

export const NEWS_PAGE_SIZE = 24;
export const newsPages = Math.max(1, Math.ceil(allNews.length / NEWS_PAGE_SIZE));
export const newsPageHref = (page: number) => (page <= 1 ? "/novinky/" : `/novinky/strana/${page}/`);
export const newsPage = (page: number) => allNews.slice((page - 1) * NEWS_PAGE_SIZE, page * NEWS_PAGE_SIZE);
/** First page on which each year's articles start (for the year chips). */
export const yearPage = () => {
  const out: { year: string; page: number }[] = [];
  allNews.forEach((n, i) => {
    const year = n.data.date.slice(0, 4);
    if (!out.some((y) => y.year === year)) out.push({ year, page: Math.floor(i / NEWS_PAGE_SIZE) + 1 });
  });
  return out;
};
