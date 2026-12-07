// @ts-check
// Lists news articles that are one article copied twice (scripts/lib/news-duplicates.mjs):
// npm run news:duplicates. Exits with 1 when it finds any. Merge a group by keeping one file (the
// one the season data links through its sourceUrl, data/seasons/*.json `reportSourceUrl`), deleting
// the others in src/content/news/ and src/content/news-en/, pointing data/old-site-map.json at the
// kept article and adding 301s for the removed CS and EN URLs to public/_redirects.
import { readdir, readFile } from "node:fs/promises";
import { findDuplicates, parseArticle } from "./lib/news-duplicates.mjs";

const DIR = new URL("../src/content/news/", import.meta.url);
const files = (await readdir(DIR)).filter((f) => f.endsWith(".md")).sort();
const articles = await Promise.all(files.map(async (f) => parseArticle(f.replace(/\.md$/, ""), await readFile(new URL(f, DIR), "utf8"))));
const groups = findDuplicates(articles);
for (const g of groups) console.log(`${g.ids.join("  ")}\n  ${g.reasons.join("; ")}`);
console.log(`news-duplicates: ${groups.length} group(s) in ${articles.length} articles`);
if (groups.length) process.exitCode = 1;
