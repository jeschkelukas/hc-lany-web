// Shared helpers: slugs, dates, JSON/MD writers and the migration report collector.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const SITE = "https://hclany.estranky.cz";

// Files of the old website that carry personal data: birth dates on the rosters and in the season
// presentations (.pps), a birthday with its date in one set of minutes. They are never downloaded
// or published; their hockey content (tables, placements) lives in the data instead.
const PRIVATE_FILES = [/soupisk/i, /\.pps$/i, /\/file\/239\/zapis-c\.02_2020\.pdf$/i];
export const isPrivateFile = (url) => PRIVATE_FILES.some((r) => r.test(decodeURIComponent(String(url).split("?")[0])));

export const slugify = (s) =>
  (s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " a ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

/** ASCII slug from an old URL's file name ("/clanky/bnb-cup/hc-lany---old-stars-4---1.html" → "hc-lany-old-stars-4-1"). */
export const slugFromUrl = (url) => {
  const path = decodeURIComponent(new URL(url).pathname).replace(/\/$/, "");
  const last = path.split("/").pop().replace(/\.html?$/i, "");
  return slugify(last);
};

const pad = (n) => String(n).padStart(2, "0");

/** "4.10.2022", "4. 10. 2022", "06.11.16" → "2022-10-04" (2-digit years → 20xx). */
export function parseCzDate(s, fallbackYear = null) {
  const m = /(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4}|\d{2})?/.exec(s || "");
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  let y = m[3] ? Number(m[3]) : fallbackYear;
  if (!y) return null;
  if (y < 100) y += 2000;
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

export function parseTime(s) {
  const m = /(\d{1,2})[:.](\d{2})/.exec(s || "");
  if (!m) return null;
  const h = Number(m[1]);
  if (h > 23) return null;
  return `${pad(h)}:${m[2]}`;
}

export async function writeJson(rel, data) {
  const p = join(ROOT, rel);
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, JSON.stringify(data, null, 2) + "\n");
  return p;
}

export async function writeText(rel, text) {
  const p = join(ROOT, rel);
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, text);
  return p;
}

/** Collector for notes/migration-report.md. */
export const report = {
  sections: new Map(),
  add(section, line) {
    if (!this.sections.has(section)) this.sections.set(section, []);
    const arr = this.sections.get(section);
    if (!arr.includes(line)) arr.push(line);
  },
};

/** YAML-safe double-quoted string. */
export const yq = (s) => JSON.stringify(String(s ?? ""));
