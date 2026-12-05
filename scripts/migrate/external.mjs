// External galleries (links only, never embedded): Rajče albums and YouTube playlists
// → data/gallery/external.json, preview thumbnails in src/assets/gallery/external/.
import { join } from "node:path";
import { fetchText } from "./lib/fetch.mjs";
import { parse, findAll, find, text, absUrl } from "./lib/html.mjs";
import { saveImage } from "./lib/images.mjs";
import { ROOT, writeJson, report, slugify, parseCzDate } from "./lib/util.mjs";

const RAJCE = "https://hclany.rajce.idnes.cz/";
const YOUTUBE = "https://www.youtube.com/user/lomberaci/playlists";

export async function migrateExternal(linked = []) {
  const rajce = await rajceAlbums(linked);
  const yt = await youtubePlaylists();
  await writeJson("data/gallery/external.json", [...rajce, ...yt]);
  return { rajce: rajce.length - 1, youtube: yt.length };
}

const RAJCE_RSS = "https://www.rajce.idnes.cz/export/user/hclany/albums.rss";

/**
 * The Rajče profile page renders its album list with JavaScript (114 public albums, 24 per page),
 * so we use the public RSS export (latest albums) plus every Rajče album linked from the old site.
 */
async function rajceAlbums(linked = []) {
  const albums = new Map();
  const keyOf = (u) => slugify(decodeURIComponent(u).replace(/^https?:\/\/(www\.)?(hclany\.)?rajce\.(idnes\.cz|net)\/(hclany\/album\/)?/, "").replace(/\/.*$/, "").replace(/#.*$/, ""));
  const profile = await fetchText(RAJCE);
  const total = /"public_album_count":(\d+)/.exec(profile.text || "");
  const r = await fetchText(RAJCE_RSS);
  if (r.ok) {
    const doc = parse(r.text.replace(/<(\/?)(link|guid)>/g, "<$1x$2>"));
    for (const item of findAll(doc, "item")) {
      const title = text(find(item, "title") || { children: [] }).replace(/^hclany\s*\|\s*/, "").trim();
      const url = text(find(item, "xlink") || { children: [] }).trim();
      const img = text(find(find(item, "image") || { children: [] }, "url") || { children: [] }).trim();
      const pub = text(find(item, "pubdate") || { children: [] });
      if (!url) continue;
      albums.set(keyOf(url), { title, url, kind: "rajce", date: albumDate(title, url) || rssDate(pub), count: null, thumbnail: null, _img: img });
    }
  } else report.add("Externí – Rajče", `${RAJCE_RSS} → HTTP ${r.status}`);
  for (const l of linked) {
    const k = keyOf(l.url);
    if (!k || albums.has(k) || !/rajce/.test(l.url)) continue;
    let u = l.url.replace(/#.*$/, "");
    if (/hclanyzaci|hclany-dorost/.test(u) === false && !/\/album\//.test(u) && !/hclany\.rajce\.idnes\.cz\/[^/]+\/?$/.test(u)) continue;
    albums.set(k, { title: l.title, url: u, kind: "rajce", date: albumDate(l.title, u) || l.date || null, count: null, thumbnail: null });
  }
  report.add(
    "Externí – Rajče",
    `Profil ${RAJCE} má ${total ? total[1] : "?"} veřejných alb, ale seznam se načítá JavaScriptem. Převzato ${albums.size} alb: posledních alb z RSS ${RAJCE_RSS} a alba odkazovaná ze starého webu; zbytek je dostupný přes odkaz na profil (první položka).`,
  );
  const list = [{ title: "Všechna alba HC Lány na Rajčeti", url: RAJCE, kind: "rajce", date: null, count: total ? Number(total[1]) : null, thumbnail: null }];
  for (const a of [...albums.values()].sort((x, y) => (y.date || "").localeCompare(x.date || ""))) {
    if (a._img) {
      const file = `rajce-${slugify(a.title).slice(0, 60)}.jpg`;
      const res = await saveImage(a._img, join(ROOT, "src/assets/gallery/external", file), { maxEdge: 800 });
      if (res.ok) a.thumbnail = file;
    }
    delete a._img;
    list.push(a);
  }
  return list;
}

function albumDate(title, url) {
  const m = /(20\d\d)[_.-](\d{1,2})[_.-](\d{1,2})/.exec(`${title} ${url}`);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  const c = /(\d{1,2})\.(\d{1,2})\.(20\d\d)/.exec(`${title} ${url}`);
  return c ? parseCzDate(c[0]) : null;
}

function rssDate(s) {
  const d = new Date(s);
  return isNaN(d) ? null : d.toISOString().slice(0, 10);
}

async function youtubePlaylists() {
  const r = await fetchText(YOUTUBE);
  const channel = { title: "YouTube kanál HC Lány (lomberaci) – videa ze zápasů", url: "https://www.youtube.com/user/lomberaci", kind: "youtube", date: null, count: null, thumbnail: null };
  if (!r.ok || /consent\.youtube\.com|before you continue/i.test(r.url + r.text.slice(0, 3000))) {
    report.add("Externí – YouTube", `${YOUTUBE} nelze přečíst bez JavaScriptu/souhlasu s cookies (HTTP ${r.status}) – uložen jen odkaz na kanál.`);
    return [channel];
  }
  // ytInitialData holds the playlists; parse the JSON blob.
  const m = /var ytInitialData = (\{.*?\});<\/script>/s.exec(r.text) || /ytInitialData"\]\s*=\s*(\{.*?\});/s.exec(r.text);
  const playlists = new Map();
  if (m) {
    let data = null;
    try {
      data = JSON.parse(m[1]);
    } catch {}
    const walk = (o) => {
      if (!o || typeof o !== "object") return;
      const pr = o.gridPlaylistRenderer || o.playlistRenderer;
      if (pr?.playlistId) {
        const title = pr.title?.runs?.map((x) => x.text).join("") || pr.title?.simpleText;
        const count = Number(pr.videoCountText?.runs?.[0]?.text || pr.videoCount || NaN);
        const thumb = pr.thumbnail?.thumbnails?.at(-1)?.url || pr.thumbnailRenderer?.playlistVideoThumbnailRenderer?.thumbnail?.thumbnails?.at(-1)?.url;
        playlists.set(pr.playlistId, { title, url: `https://www.youtube.com/playlist?list=${pr.playlistId}`, kind: "youtube", date: null, count: Number.isFinite(count) ? count : null, _img: thumb });
      }
      const lvm = o.lockupViewModel;
      if (lvm?.contentId && /PLAYLIST/.test(lvm.contentType || "")) {
        const title = lvm.metadata?.lockupMetadataViewModel?.title?.content;
        const thumbVm = lvm.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel;
        const thumb = thumbVm?.image?.sources?.at(-1)?.url;
        const badge = JSON.stringify(thumbVm?.overlays || []).match(/(\d+)\s*(videí|videa|video|videos)/i);
        playlists.set(lvm.contentId, { title, url: `https://www.youtube.com/playlist?list=${lvm.contentId}`, kind: "youtube", date: null, count: badge ? Number(badge[1]) : null, _img: thumb });
      }
      for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v);
    };
    walk(data);
  }
  if (!playlists.size) {
    report.add("Externí – YouTube", `${YOUTUBE}: seznam playlistů se ze statického HTML nepodařilo vyčíst – uložen jen odkaz na kanál.`);
    return [channel];
  }
  const out = [];
  for (const p of playlists.values()) {
    if (p._img) {
      const file = `youtube-${slugify(p.title || "playlist").slice(0, 60)}.jpg`;
      const res = await saveImage(p._img.startsWith("//") ? "https:" + p._img : p._img, join(ROOT, "src/assets/gallery/external", file), { maxEdge: 800 });
      p.thumbnail = res.ok ? file : null;
    } else p.thumbnail = null;
    delete p._img;
    out.push(p);
  }
  return out;
}
