// Generic page reader for estranky.cz article pages: title, date (when listed), body node,
// tables, attachments and links. Used by every section of the migration.
import { fetchText } from "./lib/fetch.mjs";
import { parse, find, findAll, text, absUrl } from "./lib/html.mjs";
import { SITE } from "./lib/util.mjs";

const pageCache = new Map();

/** Fetch and parse an estranky page. Returns null on HTTP error. */
export async function readPage(url) {
  url = url.trim().replace(/ /g, "%20");
  if (pageCache.has(url)) return pageCache.get(url);
  const r = await fetchText(url);
  if (!r.ok) {
    const res = { url, ok: false, status: r.status };
    pageCache.set(url, res);
    return res;
  }
  const doc = parse(r.text);
  const article = find(doc, "div.article") || doc;
  const area = find(article, "div.editor-area");
  const h2 = find(article, "span.span-a-title") || find(article, "h2");
  const og = findAll(doc, "meta").find((m) => m.attrs.property === "og:title");
  const titleTag = find(doc, "title");
  let title = h2 ? text(h2) : "";
  if (!title && og) title = (og.attrs.content || "").trim();
  if (!title && titleTag) title = text(titleTag).replace(/^HOKEJOVÝ KLUB LÁNY, z\.s\.\s*-\s*/, "");
  const res = { url, ok: true, status: r.status, doc, article, area, title: title.replace(/\s+/g, " ").trim(), html: r.text };
  pageCache.set(url, res);
  return res;
}

/** All links inside a node, resolved, with their text. */
export function linksIn(node, base) {
  if (!node) return [];
  return findAll(node, "a")
    .map((a) => ({ href: absUrl((a.attrs.href || "").trim(), base), text: text(a), node: a }))
    .filter((l) => l.href);
}

export const isInternal = (href) => /^https?:\/\/hclany\.estranky\.cz\//.test(href);
export const isFile = (href) => isInternal(href) && /\/file\/\d+\//.test(href);
export const isArticle = (href) => isInternal(href) && /\/clanky\/.+\.html/.test(href);

/** Normalise an internal URL (https, no fragment, no trailing spaces). */
export function canon(href) {
  try {
    const u = new URL(href.trim());
    if (u.host === "hclany.estranky.cz") u.protocol = "https:";
    u.hash = "";
    return u.href;
  } catch {
    return href;
  }
}

/**
 * Parse an article listing page (/clanky/<cat>/ or homepage) into [{url, title, date, category}].
 */
export function parseListing(page) {
  const out = [];
  for (const art of findAll(page.doc, "div.article")) {
    const a = find(art, "h2") && find(find(art, "h2"), "a");
    if (!a) continue;
    const first = find(art, "p.first");
    const m = first && /(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/.exec(text(first));
    const third = find(art, "p.third");
    const catA = third && find(third, "a");
    out.push({
      url: canon(absUrl(a.attrs.href, SITE + "/")),
      title: text(a),
      date: m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null,
      category: catA ? { name: text(catA), url: canon(absUrl(catA.attrs.href, SITE + "/")) } : null,
    });
  }
  return out;
}
