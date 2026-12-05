// Photo albums on estranky (/fotoalbum/…, nested folders) → data/gallery/albums.json and
// src/assets/gallery/<slug>/NN.jpg (full-size originals, album order, captions when present).
import { join } from "node:path";
import { rm } from "node:fs/promises";
import { readPage } from "./crawl.mjs";
import { find, findAll, text, absUrl } from "./lib/html.mjs";
import { saveImage, bestImageUrl } from "./lib/images.mjs";
import { SITE, ROOT, writeJson, report, slugify, parseCzDate } from "./lib/util.mjs";

const ROOT_ALBUM = `${SITE}/fotoalbum/`;

export async function migrateGallery() {
  const albums = [];
  const used = new Set();
  let photos = 0;
  let failed = 0;

  const visited = new Map(); // album URL → slug (the root listing repeats some nested albums)
  async function visit(url, parentSlug, info) {
    if (visited.has(url)) {
      report.add("Galerie", `Album ${url} je na webu odkázané vícekrát (i jako ${parentSlug ? `podsložka „${parentSlug}“` : "složka nejvyšší úrovně"}) – převedeno jen jednou („${visited.get(url)}“).`);
      return;
    }
    const page = await readPage(url);
    if (!page.ok) {
      report.add("Galerie", `Album ${url} → HTTP ${page.status}`);
      return;
    }
    const box = find(page.doc, "#photo-album");
    if (!box) {
      report.add("Galerie", `Album ${url}: nenalezen obsah alba.`);
      return;
    }
    const title = text(find(box, "h2") || { children: [] }) || info?.title || "";
    // Sub-folders with their metadata.
    const folders = [];
    for (const f of findAll(box, "div.folder")) {
      const a = find(find(f, "div.folder-info") || f, "h3");
      const link = a && find(a, "a");
      if (!link) continue;
      const meta = text(find(f, "div.folder-info") || f);
      folders.push({
        url: absUrl(link.attrs.href, url),
        title: (link.attrs.title || text(link)).trim(),
        date: parseCzDate((/Datum:\s*([\d.\s]+)/.exec(meta) || [])[1] || ""),
        count: Number((/Fotografií:\s*(\d+)/.exec(meta) || [])[1] ?? NaN),
      });
    }
    // Description text (anything in the album box that is not folders/photos).
    const descNode = find(box, "div.album-description") || find(box, "p.album-description") || find(box, "div#album-description");
    const description = descNode ? text(descNode) : null;
    // Photos of this album (paginated listings are followed).
    const list = [];
    let listUrl = url;
    const seenPages = new Set();
    while (listUrl && !seenPages.has(listUrl)) {
      seenPages.add(listUrl);
      const lp = listUrl === url ? page : await readPage(listUrl);
      const pbox = find(lp.doc, "#photos");
      if (pbox) {
        for (const wrap of findAll(pbox, "div.photo-wrap")) {
          const a = find(wrap, "a");
          const img = a && find(a, "img");
          if (!a || !img) continue;
          const href = absUrl(a.attrs.href, listUrl);
          list.push({ href, thumb: absUrl(img.attrs.src, listUrl), title: (img.attrs.alt || "").trim() });
        }
      }
      const next = findAll(lp.doc, "a").find((x) => /další|next|»/i.test(text(x) + (x.attrs.title || "")) && /\/fotoalbum\/.*\/\d*\/?$|strana|\.\d+\/$/.test(x.attrs.href || "") && !/\.html$/.test(x.attrs.href || ""));
      listUrl = next ? absUrl(next.attrs.href, listUrl) : null;
    }
    let slug = slugify(new URL(url).pathname.replace(/^\/fotoalbum\//, "").replace(/\/$/, "").split("/").pop()) || "album";
    if (used.has(slug)) slug = slugify(`${parentSlug || ""}-${slug}`);
    for (let k = 2; used.has(slug); k++) slug = slugify(`${slug.replace(/-\d+$/, "")}-${k}`);
    used.add(slug);
    visited.set(url, slug);
    const album = { slug, title: niceTitle(title), sourceUrl: url, date: info?.date || null, photos: [] };
    if (description) album.description = description;
    if (parentSlug) album.parent = parentSlug;
    if (folders.length) album.children = [];
    await rm(join(ROOT, "src/assets/gallery", slug), { recursive: true, force: true });
    let n = 0;
    for (const p of list) {
      // Photo page: mid-size image, title and comment.
      const pp = await readPage(p.href);
      let mid = null;
      let caption = null;
      if (pp.ok) {
        const im = find(pp.doc, "#photo_curr_img");
        mid = im ? absUrl(im.attrs.src, p.href) : null;
        const ttl = text(find(pp.doc, "#photo_curr_title") || { children: [] });
        const com = text(find(pp.doc, "#photo_curr_comment") || { children: [] });
        caption = [isFileName(ttl) ? "" : ttl, com].filter(Boolean).join(" – ") || null;
      }
      if (!mid) {
        // Derive from the thumbnail id + the file name in the photo URL.
        const id = /\/img\/tiny\/(\d+)\./.exec(p.thumb)?.[1];
        const name = decodeURIComponent(p.href.split("/").pop().replace(/\.html$/, ""));
        if (id) mid = `${SITE}/img/mid/${id}/${name}`;
      }
      if (!mid) {
        report.add("Galerie – nestažené fotky", `${p.href}: nenalezena adresa obrázku`);
        failed++;
        continue;
      }
      const best = await bestImageUrl(mid);
      n++;
      const file = `${String(n).padStart(3, "0")}.jpg`;
      const res = await saveImage(best, join(ROOT, "src/assets/gallery", slug, file));
      if (!res.ok) {
        n--;
        failed++;
        report.add("Galerie – nestažené fotky", `${best} (${res.error})`);
        continue;
      }
      if (best === mid) report.add("Galerie – jen zmenšená verze", `${slug}/${file}: originál nedostupný, použita střední velikost ${mid}`);
      photos++;
      album.photos.push(caption ? { file, caption } : { file });
    }
    const idx = albums.push(album) - 1;
    if (info && Number.isFinite(info.count)) album._expected = info.count;
    for (const f of folders) {
      const childSlugBefore = albums.length;
      await visit(f.url, slug, f);
      if (albums[childSlugBefore]) albums[idx].children.push(albums[childSlugBefore].slug);
    }
  }

  const root = await readPage(ROOT_ALBUM);
  const top = [];
  if (root.ok) {
    for (const f of findAll(find(root.doc, "#photo-album") || root.doc, "div.folder")) {
      const link = find(find(f, "h3") || f, "a");
      if (!link) continue;
      const meta = text(find(f, "div.folder-info") || f);
      top.push({ url: absUrl(link.attrs.href, ROOT_ALBUM), title: link.attrs.title || text(link), date: parseCzDate((/Datum:\s*([\d.\s]+)/.exec(meta) || [])[1] || ""), count: Number((/Fotografií:\s*(\d+)/.exec(meta) || [])[1] ?? NaN) });
    }
  }
  if (!top.length) {
    // Fallback: the sidebar list of albums.
    const home = await readPage(`${SITE}/`);
    for (const a of findAll(home.doc, "a")) if (/^\/fotoalbum\/[^/]+\/$/.test(a.attrs.href || "")) top.push({ url: absUrl(a.attrs.href, SITE), title: text(a) });
  }
  for (const t of top) await visit(t.url, null, t);
  // Container albums without photos keep their children list; empty leaf albums are reported.
  for (const a of albums) if (!a.photos.length && !a.children?.length) report.add("Galerie", `Album „${a.title}“ je prázdné (${a.sourceUrl}).`);
  // The folder count on the old site includes nested albums: compare with the whole subtree.
  const bySlug = new Map(albums.map((a) => [a.slug, a]));
  const total = (a) => a.photos.length + (a.children || []).reduce((s, c) => s + (bySlug.has(c) ? total(bySlug.get(c)) : 0), 0);
  for (const a of albums) {
    if (a._expected !== undefined && a._expected !== total(a)) report.add("Galerie", `${a.title}: složka uvádí ${a._expected} fotek, staženo ${total(a)} včetně podsložek (${a.sourceUrl}).`);
    delete a._expected;
  }
  await writeJson("data/gallery/albums.json", albums);
  return { albums: albums.length, photos, failed };
}

const isFileName = (s) =>
  !s ||
  /\.(jpe?g|png|gif|bmp)$/i.test(s) ||
  /^(img|dsc|dscn|p|pict|image|foto|photo)[_ -]?\d+/i.test(s) ||
  /^\d+$/.test(s) ||
  /^\d+(_\d+)+_[on]$/.test(s) || // Facebook export names
  /\d{4}-\d{2}-\d{2} at \d/.test(s) || // "WhatsApp Image 2026-01-18 at 17.21.57"
  /^_/.test(s);

function niceTitle(t) {
  const s = (t || "").replace(/\s+/g, " ").trim();
  const letters = s.replace(/[^\p{L}]/gu, "");
  if (letters && letters === letters.toUpperCase()) {
    // "TROCHA HISTORIE" → "Trocha historie"; keep "HC", "A", "B".
    return s
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase())
      .replace(/(^|\s)hc(?=\s|$)/gi, "$1HC")
      .replace(/lány/g, "Lány")
      .replace(/(Lány\s)(a|b)(?=\s|$)/g, (m, sp, l) => sp + l.toUpperCase())
      .replace(/winter classic/i, "Winter Classic")
      .replace(/czech open hobby cup pilsen/i, "Czech Open Hobby Cup Pilsen");
  }
  return s;
}
