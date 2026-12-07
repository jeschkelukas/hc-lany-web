// @ts-check
// Pure parts of the media update (scripts/media/update.mjs): reading the Rajče RSS and the YouTube
// Atom feed, and writing the automatic news items. No network, no files, no dependencies (the
// workflow runs the update without `npm ci`), so the unit tests can run them on saved feeds.

/**
 * A new item of one of the feeds.
 * @typedef {{ id: string, url: string, title: string, date: string | null, thumb: string | null }} FeedItem
 */

/**
 * One language version of an automatic article.
 * @typedef {object} Article
 * @property {string} title
 * @property {string} date "YYYY-MM-DD"
 * @property {"rajce" | "youtube"} kind
 * @property {string} url
 * @property {string | null} cover file in src/assets/gallery/external/
 * @property {string} coverAlt
 * @property {string} excerpt
 * @property {string} body markdown
 */

/** @typedef {{ slug: string, cs: Article, en: Article }} ArticlePair */

/** @param {string} s */
export const decode = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").trim();
/** @param {string} xml @param {string} name @returns {string | null} */
export const tag = (xml, name) => { const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml); return m ? decode(m[1] ?? "") : null; };
/** @param {string} xml @param {string} name @param {string} a @returns {string | null} */
export const attr = (xml, name, a) => new RegExp(`<${name}\\s[^>]*${a}="([^"]+)"`).exec(xml)?.[1] ?? null;
/** @param {number} n */
export const videosCs = (n) => (n >= 2 && n <= 4 ? `přibyla ${n} videa` : `přibylo ${n} videí`);
/** @param {string} s */
export const slugify = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
/** @param {string} iso */
export const pragueDay = (iso) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" }).format(new Date(iso));
/** @param {string} day */
export const czDate = (day) => { const [y, m, d] = day.split("-").map(Number); return `${d}. ${m}. ${y}`; };
/** @param {string} day */
export const enDate = (day) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
/** @param {unknown} s */
const yaml = (s) => JSON.stringify(s);

/** @param {string} xml @returns {FeedItem[]} */
export const rajceItems = (xml) => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, it = ""]) => {
  const url = tag(it, "link");
  const title = (tag(it, "title") ?? "").replace(/^hclany\s*\|\s*/i, "").trim();
  const pubDate = tag(it, "pubDate");
  const date = pubDate ? pragueDay(new Date(pubDate).toISOString()) : null;
  const thumb = tag(tag(it, "image") ?? "", "url");
  return url && title ? [{ id: url, url, title, date, thumb }] : [];
});

/** @param {string} xml @returns {FeedItem[]} */
export const youtubeItems = (xml) => [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, e = ""]) => {
  const id = tag(e, "yt:videoId");
  const url = `https://www.youtube.com/watch?v=${id}`;
  const title = (tag(e, "title") ?? "").replace(/\s+/g, " ").trim();
  const published = tag(e, "published");
  const date = published ? pragueDay(published) : null;
  const thumb = attr(e, "media:thumbnail", "url");
  return id && title ? [{ id, url, title, date, thumb }] : [];
});

/**
 * Markdown file of one language version ("news" is Czech, "news-en" English).
 * @param {"news" | "news-en"} dir
 * @param {Article} a
 */
export const articleFile = (dir, a) => {
  const fm = [`title: ${yaml(a.title)}`, `date: ${yaml(a.date)}`, ...(dir === "news" ? [`category: "klub"`, `topic: "akce"`] : []),
    ...(a.cover ? [`cover: ${yaml(`../../assets/gallery/external/${a.cover}`)}`, `coverAlt: ${yaml(a.coverAlt)}`] : []),
    `excerpt: ${yaml(a.excerpt)}`, `auto: { kind: ${yaml(a.kind)}, url: ${yaml(a.url)} }`];
  return `---\n${fm.join("\n")}\n---\n${a.body}\n`;
};

/**
 * The news item about a new Rajče album.
 * @param {FeedItem} a
 * @param {string} day "YYYY-MM-DD"
 * @param {string | null} thumb
 * @returns {ArticlePair}
 */
export const albumArticle = (a, day, thumb) => ({
  slug: `nove-fotky-${slugify(a.title)}`,
  cs: {
    title: `Nové fotky: ${a.title}`, date: day, kind: "rajce", url: a.url, cover: thumb, coverAlt: `Náhled alba ${a.title}`,
    excerpt: `Na Rajčeti přibylo nové album ${a.title}.`,
    body: `Na Rajčeti přibylo nové album **${a.title}** (${czDate(day)}).\n\n[Prohlédnout album na Rajčeti](${a.url})\n\nVšechna alba klubu najdete v [Galerii](/galerie/).`,
  },
  en: {
    title: `New photos: ${a.title}`, date: day, kind: "rajce", url: a.url, cover: thumb, coverAlt: `Preview of the album ${a.title}`,
    excerpt: `A new photo album, ${a.title}, is on Rajče.`,
    body: `A new photo album, **${a.title}** (${enDate(day)}), is on Rajče.\n\n[View the album on Rajče](${a.url})\n\nAll the club's albums are in the [Gallery](/en/gallery/).`,
  },
});

/**
 * New videos by upload day (the club uploads a game in parts on one day: one news item per day).
 * @param {FeedItem[]} videos
 * @returns {Map<string, FeedItem[]>}
 */
export const videosByDay = (videos) => {
  /** @type {Map<string, FeedItem[]>} */
  const byDay = new Map();
  for (const v of videos) { const d = v.date ?? "?"; byDay.set(d, [...(byDay.get(d) ?? []), v]); }
  return byDay;
};

/**
 * The parts of one game in order ("… 01", "… 02", … "… 17": numbers compared as numbers). The feed
 * order says nothing about it: the parts are uploaded in batches, a few seconds apart.
 * @param {FeedItem[]} list
 */
export const inPartOrder = (list) => list.slice().sort((x, y) => x.title.localeCompare(y.title, "cs", { numeric: true }));

/**
 * The news item about the videos of one day; null for an empty list. Its link and cover are those of
 * the first part (inPartOrder).
 * @param {string} day
 * @param {FeedItem[]} list
 * @param {string | null} thumb thumbnail of that first part
 * @returns {ArticlePair | null}
 */
export const videoArticle = (day, list, thumb) => {
  const parts = inPartOrder(list);
  const [first] = parts;
  if (!first) return null;
  const name = list.length === 1 ? first.title : first.title.replace(/\s*\d+$/, "").trim();
  const links = () => parts.map((v) => `- [${v.title}](${v.url})`).join("\n");
  return {
    slug: `${list.length === 1 ? "nove-video" : "nova-videa"}-${slugify(`${day}-${name}`)}`,
    cs: {
      title: list.length === 1 ? `Nové video: ${name}` : `Nová videa: ${name}`, date: day, kind: "youtube", url: first.url, cover: thumb, coverAlt: `Náhled videa ${name}`,
      excerpt: list.length === 1 ? `Na YouTube kanálu klubu je nové video ${name}.` : `Na YouTube kanálu klubu ${videosCs(list.length)}: ${name}.`,
      body: `${list.length === 1 ? "Na YouTube kanálu klubu je nové video" : `Na YouTube kanálu klubu ${videosCs(list.length)}`} (${czDate(day)}):\n\n${links()}\n\nDalší videa najdete v [Galerii](/galerie/#videa).`,
    },
    en: {
      title: list.length === 1 ? `New video: ${name}` : `New videos: ${name}`, date: day, kind: "youtube", url: first.url, cover: thumb, coverAlt: `Preview of the video ${name}`,
      excerpt: list.length === 1 ? `A new video on the club's YouTube channel: ${name}.` : `${list.length} new videos on the club's YouTube channel: ${name}.`,
      body: `${list.length === 1 ? "A new video on the club's YouTube channel" : `${list.length} new videos on the club's YouTube channel`} (${enDate(day)}):\n\n${links()}\n\nMore videos are in the [Gallery](/en/gallery/#videos).`,
    },
  };
};
