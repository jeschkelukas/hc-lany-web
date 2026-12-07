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
// Feed parsing and the article texts are in scripts/media/feeds.mjs.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { errorMessage } from "../gamestats/util.mjs";
import { albumArticle, articleFile, inPartOrder, pragueDay, rajceItems, slugify, videoArticle, videosByDay, youtubeItems } from "./feeds.mjs";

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
/** @import { Article, ArticlePair, FeedItem } from "./feeds.mjs" */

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

/** @param {ArticlePair} article */
const writeArticle = ({ slug, cs, en }) => {
  /** @type {["news" | "news-en", Article][]} */
  const versions = [["news", cs], ["news-en", en]];
  for (const [dir, a] of versions) {
    const path = join(ROOT, "src/content", dir, `${slug}.md`);
    if (existsSync(path)) continue;
    mkdirSync(join(ROOT, "src/content", dir), { recursive: true });
    writeFileSync(path, articleFile(dir, a));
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
      writeArticle(albumArticle(a, a.date ?? pragueDay(new Date().toISOString()), thumb));
      articles += 1;
    }
    for (const [day, list] of videosByDay(newVideos)) {
      const [first] = inPartOrder(list);
      const article = videoArticle(day, list, (first && videoList.find((x) => x.id === first.id)?.thumbnail) ?? null);
      if (!article) continue;
      writeArticle(article);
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
