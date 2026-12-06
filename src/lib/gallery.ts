// Photo gallery: albums downloaded from the old website (data/gallery/albums.json, photos in
// src/assets/gallery/<slug>/), albums from the club archive (data/gallery/club-archive.json) and links to Rajče albums and YouTube playlists (data/gallery/external.json).
import type { ImageMetadata } from "astro";
import type { Album, ExternalAlbum, VideoItem } from "./schema";
import { isHiddenMedia } from "./news";
import { assetOrNull } from "./images";
import { fixUrl } from "./external-links.mjs";

const files = import.meta.glob<{ default: unknown }>("../../data/gallery/*.json", { eager: true });
const read = <T>(name: string, fallback: T): T => (files[`../../data/gallery/${name}.json`]?.default as T) ?? fallback;

export interface AlbumView extends Album {
  images: { file: string; caption?: string; image: ImageMetadata }[];
  cover: ImageMetadata | null;
}

// Albums from the old website plus photos from the club archive kept by the chairman
// (data/gallery/club-archive.json; the migration rewrites albums.json, so they live apart).
const allAlbums = [...read<Album[]>("albums", []), ...read<Album[]>("club-archive", [])];
export const albums: AlbumView[] = allAlbums.map((a) => {
  const images = a.photos.map((p) => ({ ...p, image: assetOrNull(`gallery/${a.slug}/${p.file}`) })).filter((p): p is AlbumView["images"][number] => !!p.image);
  return { ...a, images, cover: images[0]?.image ?? null };
}).filter((a) => a.images.length > 0).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.title.localeCompare(b.title, "cs"));

/** Albums grouped by the top-level folders of the old website (HC Lány – žáci, HC Lány A, …), in
 *  the original order; each section holds the folder's own photos and all nested albums, newest first. */
const raw = allAlbums;
const topOf = (a: Album): Album => {
  let x = a;
  for (let i = 0; i < 10 && x.parent; i += 1) x = raw.find((y) => y.slug === x.parent) ?? x;
  return x;
};
export const albumSections = raw.filter((a) => !a.parent).map((top) => ({
  slug: top.slug,
  title: top.title,
  albums: albums.filter((a) => topOf(a).slug === top.slug),
})).filter((s) => s.albums.length > 0);

export interface ExternalView extends ExternalAlbum { image: ImageMetadata | null }
const external: ExternalView[] = read<ExternalAlbum[]>("external", []).filter((e) => !isHiddenMedia(e.url)).map((e) => ({ ...e, url: fixUrl(e.url), image: assetOrNull(e.thumbnail ? `gallery/external/${e.thumbnail}` : null) }));
const byDate = (a: ExternalView, b: ExternalView) => (b.date ?? "").localeCompare(a.date ?? "") || b.title.localeCompare(a.title, "cs");
export const rajceAlbums = external.filter((e) => e.kind === "rajce").sort(byDate);
export const youtubeLists = external.filter((e) => e.kind === "youtube").sort(byDate);
/** Latest single videos from the channel feed, newest first. */
export interface VideoView extends VideoItem { image: ImageMetadata | null }
export const latestVideos: VideoView[] = read<VideoItem[]>("videos", []).filter((v) => !isHiddenMedia(v.url))
  .map((v) => ({ ...v, image: assetOrNull(v.thumbnail ? `gallery/external/${v.thumbnail}` : null) }))
  .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")).slice(0, 8);

/** Album about a given topic (e.g. "winter-classic-2026") for links from other pages. */
export const albumHref = (needle: string): string | null => {
  const local = albums.find((a) => a.slug.includes(needle));
  if (local) return `/galerie/${local.slug}/`;
  const remote = rajceAlbums.find((e) => e.url.includes(needle));
  return remote?.url ?? null;
};
