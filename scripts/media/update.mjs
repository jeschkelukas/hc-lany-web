// @ts-check
// npm run media:update — new photo albums on Rajče and new videos on the club's YouTube channel.
// Reads two public feeds (no API key): the Rajče RSS of the club's latest albums and the YouTube
// channel's Atom feed. Every item not seen before:
//   - album → data/gallery/external.json (kind "rajce"), video → data/gallery/videos.json;
//   - thumbnail → src/assets/gallery/external/;
//   - a news article in Czech (src/content/news/) and English (src/content/news-en/):
//     "Nové fotky: <album>" / "Nové video: <title>" (videos of one day form one article).
// Idempotent: what was seen is stored in data/gallery/feeds.json; the first run only records the
// current items (no flood of articles). Items listed in data/manual/media-hidden.json are skipped
// and hidden on the site. GitHub Actions runs it once an hour (scripts/media/due.mjs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { errorMessage } from "../gamestats/util.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const RAJCE_RSS = "https://www.rajce.idnes.cz/export/user/hclany/albums.rss";
const YOUTUBE_FEED = "https://www.youtube.com/feeds/videos.xml?user=lomberaci";
const UA = "hc-lany-web media update (+https://github.com/)";
const STATE = join(ROOT, "data/gallery/feeds.json");
const EXTERNAL = join(ROOT, "data/gallery/external.json");
const VIDEOS = join(ROOT, "data/gallery/videos.json");
const HIDDEN = join(ROOT, "data/manual/media-hidden.json");
const THUMBS = join(ROOT, "src/assets/gallery/external");

/** @import { ExternalAlbum, VideoItem } from "../../src/lib/schema.ts" */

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

/**
 * @template T
 * @param {string} f
 * @param {T} fallback
 * @returns {T}
 */
const readJson = (f, fallback) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : fallback);
/**
 * data/gallery/feeds.json, or null before the first run.
 * @returns {{ rajce?: string[], youtube?: string[] } | null}
 */
const readState = () => readJson(STATE, null);
/** @param {string} f @param {unknown} v */
const writeJson = (f, v) => writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
/** @param {string} s */
const decode = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").trim();
/** @param {string} xml @param {string} name @returns {string | null} */
const tag = (xml, name) => { const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml); return m ? decode(m[1] ?? "") : null; };
/** @param {string} xml @param {string} name @param {string} a @returns {string | null} */
const attr = (xml, name, a) => new RegExp(`<${name}\\s[^>]*${a}="([^"]+)"`).exec(xml)?.[1] ?? null;
/** @param {number} n */
const videosCs = (n) => (n >= 2 && n <= 4 ? `přibyla ${n} videa` : `přibylo ${n} videí`);
/** @param {string} s */
const slugify = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
/** @param {string} iso */
const pragueDay = (iso) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" }).format(new Date(iso));
/** @param {string} day */
const czDate = (day) => { const [y, m, d] = day.split("-").map(Number); return `${d}. ${m}. ${y}`; };
/** @param {string} day */
const enDate = (day) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
/** @param {unknown} s */
const yaml = (s) => JSON.stringify(s);

/** @param {string} url */
const response = async (url) => {
  const r = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r;
};
/** @param {string} url */
const get = async (url) => (await response(url)).text();
/** @param {string} url */
const getBinary = async (url) => Buffer.from(await (await response(url)).arrayBuffer());

/** @param {string} xml @returns {FeedItem[]} */
const rajceItems = (xml) => [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, it = ""]) => {
  const url = tag(it, "link");
  const title = (tag(it, "title") ?? "").replace(/^hclany\s*\|\s*/i, "").trim();
  const pubDate = tag(it, "pubDate");
  const date = pubDate ? pragueDay(new Date(pubDate).toISOString()) : null;
  const thumb = tag(tag(it, "image") ?? "", "url");
  return url && title ? [{ id: url, url, title, date, thumb }] : [];
});

/** @param {string} xml @returns {FeedItem[]} */
const youtubeItems = (xml) => [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, e = ""]) => {
  const id = tag(e, "yt:videoId");
  const url = `https://www.youtube.com/watch?v=${id}`;
  const title = (tag(e, "title") ?? "").replace(/\s+/g, " ").trim();
  const published = tag(e, "published");
  const date = published ? pragueDay(published) : null;
  const thumb = attr(e, "media:thumbnail", "url");
  return id && title ? [{ id, url, title, date, thumb }] : [];
});

/** @param {string | null} url @param {string} name @returns {Promise<string | null>} */
const saveThumb = async (url, name) => {
  if (!url) return null;
  try {
    mkdirSync(THUMBS, { recursive: true });
    const file = `${name}.jpg`;
    writeFileSync(join(THUMBS, file), await getBinary(url));
    return file;
  } catch (e) { console.warn(`thumbnail ${url}: ${errorMessage(e)}`); return null; }
};

/** @param {string} slug @param {Article} cs @param {Article} en */
const writeArticle = (slug, cs, en) => {
  /** @type {[string, Article][]} */
  const versions = [["news", cs], ["news-en", en]];
  for (const [dir, a] of versions) {
    const path = join(ROOT, "src/content", dir, `${slug}.md`);
    if (existsSync(path)) continue;
    mkdirSync(join(ROOT, "src/content", dir), { recursive: true });
    const fm = [`title: ${yaml(a.title)}`, `date: ${yaml(a.date)}`, ...(dir === "news" ? [`category: "klub"`, `topic: "akce"`] : []),
      ...(a.cover ? [`cover: ${yaml(`../../assets/gallery/external/${a.cover}`)}`, `coverAlt: ${yaml(a.coverAlt)}`] : []),
      `excerpt: ${yaml(a.excerpt)}`, `auto: { kind: ${yaml(a.kind)}, url: ${yaml(a.url)} }`];
    writeFileSync(path, `---\n${fm.join("\n")}\n---\n${a.body}\n`);
  }
};

const main = async () => {
  const state = readState();
  /** @type {{ hide?: string[] }} */
  const hiddenJson = readJson(HIDDEN, { hide: [] });
  const hidden = new Set(hiddenJson.hide ?? []);
  /** @param {FeedItem} x */
  const isHidden = (x) => hidden.has(x.url) || hidden.has(x.id);
  const [rajceXml, ytXml] = await Promise.all([get(RAJCE_RSS), get(YOUTUBE_FEED)]);
  const albums = rajceItems(rajceXml);
  const videos = youtubeItems(ytXml);
  if (!albums.length && !videos.length) throw new Error("both feeds are empty – markup changed?");

  const seen = { rajce: new Set(state?.rajce ?? []), youtube: new Set(state?.youtube ?? []) };
  const bootstrap = !state;
  const newAlbums = albums.filter((a) => !seen.rajce.has(a.id) && !isHidden(a));
  const newVideos = videos.filter((v) => !seen.youtube.has(v.id) && !isHidden(v));

  // gallery data
  /** @type {ExternalAlbum[]} */
  const external = readJson(EXTERNAL, []);
  for (const a of bootstrap ? [] : newAlbums) {
    if (external.some((e) => e.url === a.url)) continue;
    const thumbnail = await saveThumb(a.thumb, `rajce-${slugify(`${a.date ?? ""}-${a.title}`)}`);
    external.splice(1, 0, { title: a.title, url: a.url, kind: "rajce", date: a.date, count: null, thumbnail });
  }
  /** @type {VideoItem[]} */
  const videoList = readJson(VIDEOS, []);
  for (const v of (bootstrap ? videos.slice(0, 15) : newVideos)) {
    if (videoList.some((x) => x.id === v.id)) continue;
    const thumbnail = await saveThumb(v.thumb, `youtube-${v.id}`);
    videoList.push({ id: v.id, title: v.title, url: v.url, date: v.date, thumbnail });
  }
  videoList.sort((x, y) => (y.date ?? "").localeCompare(x.date ?? ""));

  // news (not on the first run)
  let articles = 0;
  if (!bootstrap) {
    for (const a of newAlbums) {
      const thumb = external.find((e) => e.url === a.url)?.thumbnail ?? null;
      const day = a.date ?? pragueDay(new Date().toISOString());
      writeArticle(`nove-fotky-${slugify(a.title)}`, {
        title: `Nové fotky: ${a.title}`, date: day, kind: "rajce", url: a.url, cover: thumb, coverAlt: `Náhled alba ${a.title}`,
        excerpt: `Na Rajčeti přibylo nové album ${a.title}.`,
        body: `Na Rajčeti přibylo nové album **${a.title}** (${czDate(day)}).\n\n[Prohlédnout album na Rajčeti](${a.url})\n\nVšechna alba klubu najdete v [Galerii](/galerie/).`,
      }, {
        title: `New photos: ${a.title}`, date: day, kind: "rajce", url: a.url, cover: thumb, coverAlt: `Preview of the album ${a.title}`,
        excerpt: `A new photo album, ${a.title}, is on Rajče.`,
        body: `A new photo album, **${a.title}** (${enDate(day)}), is on Rajče.\n\n[View the album on Rajče](${a.url})\n\nAll the club's albums are in the [Gallery](/en/gallery/).`,
      });
      articles += 1;
    }
    /** @type {Map<string, FeedItem[]>} */
    const byDay = new Map();
    for (const v of newVideos) { const d = v.date ?? "?"; byDay.set(d, [...(byDay.get(d) ?? []), v]); }
    for (const [day, list] of byDay) {
      const first = list.at(-1);
      if (!first) continue;
      const name = list.length === 1 ? first.title : first.title.replace(/\s*\d+$/, "").trim();
      const thumb = videoList.find((x) => x.id === first.id)?.thumbnail ?? null;
      const links = () => list.slice().sort((x, y) => x.title.localeCompare(y.title, "cs", { numeric: true })).map((v) => `- [${v.title}](${v.url})`).join("\n");
      writeArticle(`${list.length === 1 ? "nove-video" : "nova-videa"}-${slugify(`${day}-${name}`)}`, {
        title: list.length === 1 ? `Nové video: ${name}` : `Nová videa: ${name}`, date: day, kind: "youtube", url: first.url, cover: thumb, coverAlt: `Náhled videa ${name}`,
        excerpt: list.length === 1 ? `Na YouTube kanálu klubu je nové video ${name}.` : `Na YouTube kanálu klubu ${videosCs(list.length)}: ${name}.`,
        body: `${list.length === 1 ? "Na YouTube kanálu klubu je nové video" : `Na YouTube kanálu klubu ${videosCs(list.length)}`} (${czDate(day)}):\n\n${links()}\n\nDalší videa najdete v [Galerii](/galerie/#videa).`,
      }, {
        title: list.length === 1 ? `New video: ${name}` : `New videos: ${name}`, date: day, kind: "youtube", url: first.url, cover: thumb, coverAlt: `Preview of the video ${name}`,
        excerpt: list.length === 1 ? `A new video on the club's YouTube channel: ${name}.` : `${list.length} new videos on the club's YouTube channel: ${name}.`,
        body: `${list.length === 1 ? "A new video on the club's YouTube channel" : `${list.length} new videos on the club's YouTube channel`} (${enDate(day)}):\n\n${links()}\n\nMore videos are in the [Gallery](/en/gallery/#videos).`,
      });
      articles += 1;
    }
  }

  for (const a of albums) seen.rajce.add(a.id);
  for (const v of videos) seen.youtube.add(v.id);
  writeJson(EXTERNAL, external);
  writeJson(VIDEOS, videoList);
  writeJson(STATE, { _comment: "Feed items already handled by scripts/media/update.mjs (Rajče album URLs, YouTube video ids). Delete an entry to process it again.", rajce: [...seen.rajce].sort(), youtube: [...seen.youtube].sort() });
  console.log(`media:update${bootstrap ? " (first run: items recorded, no articles)" : ""}: ${albums.length} albums and ${videos.length} videos in the feeds, ${bootstrap ? 0 : newAlbums.length} new albums, ${bootstrap ? Math.min(15, videos.length) : newVideos.length} new videos, ${articles} articles`);
};

main().catch((e) => { console.error(e); process.exit(1); });
