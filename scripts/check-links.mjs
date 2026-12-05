// Internal link checker over the built site (dist/). Runs after `astro build` (npm run build).
// Every href/src/srcset in every HTML page that points inside the site must resolve to a file in
// dist/, and a #fragment must exist as an id on the target page. External links are not fetched.
// Exits with 1 and a list of broken links if anything is wrong.
import { readdir, readFile, stat } from "node:fs/promises";
import { join, posix, relative, sep } from "node:path";

const DIST = new URL("../dist/", import.meta.url).pathname;

const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((e) => {
  const p = join(dir, e.name);
  return e.isDirectory() ? walk(p) : [p];
}))).flat();

const exists = async (p) => stat(p).then((s) => s, () => null);

const files = await walk(DIST);
const pages = files.filter((f) => f.endsWith(".html"));
const urlOf = (file) => `/${relative(DIST, file).split(sep).join("/")}`.replace(/index\.html$/, "");

const idCache = new Map();
const idsOf = async (file) => {
  if (!idCache.has(file)) {
    const html = await readFile(file, "utf8");
    idCache.set(file, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }
  return idCache.get(file);
};

// Resolves a site path to a file in dist/ ("/a/" → a/index.html, "/a" → a or a/index.html).
const resolveFile = async (path) => {
  const clean = decodeURIComponent(path);
  const direct = join(DIST, clean);
  if (clean.endsWith("/")) return (await exists(join(direct, "index.html"))) ? join(direct, "index.html") : null;
  const s = await exists(direct);
  if (s?.isFile()) return direct;
  if (s?.isDirectory() && (await exists(join(direct, "index.html")))) return join(direct, "index.html");
  return null;
};

const broken = [];
let checked = 0;
for (const page of pages) {
  const html = await readFile(page, "utf8");
  const base = urlOf(page);
  const refs = new Set();
  for (const m of html.matchAll(/\s(?:href|src|poster)="([^"]*)"/g)) refs.add(m[1]);
  for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) for (const part of m[1].split(",")) refs.add(part.trim().split(/\s+/)[0]);
  for (const raw of refs) {
    const ref = raw.replace(/&amp;/g, "&");
    if (!ref || /^(https?:|mailto:|tel:|data:|javascript:|\/\/)/i.test(ref)) continue;
    const [pathAndQuery, fragment] = ref.split("#");
    const path = pathAndQuery.split("?")[0];
    const target = path ? (path.startsWith("/") ? path : posix.join(base.endsWith("/") ? base : posix.dirname(base), path) + (path.endsWith("/") ? "/" : "")) : base;
    checked += 1;
    const file = target === base && !path ? page : await resolveFile(target);
    if (!file) { broken.push(`${base}  →  ${ref}  (missing)`); continue; }
    if (fragment && file.endsWith(".html") && !(await idsOf(file)).has(decodeURIComponent(fragment))) broken.push(`${base}  →  ${ref}  (no id "${fragment}")`);
  }
}

if (broken.length) {
  console.error(`check-links: ${broken.length} broken internal link(s) in ${pages.length} pages:`);
  for (const b of [...new Set(broken)].slice(0, 200)) console.error(`  ${b}`);
  process.exit(1);
}
console.log(`check-links: ${checked} internal links in ${pages.length} pages, all OK`);
