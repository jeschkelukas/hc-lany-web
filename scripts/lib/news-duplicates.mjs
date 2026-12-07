// @ts-check
// Duplicate news articles. The old-site migration copied some reports twice (the same article
// listed under two categories of the old website): same day, same title, the same text. Used by
// scripts/news-duplicates.mjs (npm run news:duplicates).
//
// The same scoreline alone is NOT a duplicate: the club plays the same opponents every season, so
// "HC Lány B - HC Blue Středokluky 5:3" was a real result three times (2014, 2015, 2017), each with
// its own scorers and periods.

/**
 * @typedef {{ matchDate?: string | null, opponent: string, score: [number, number] }} Report
 * @typedef {{ id: string, title: string, date: string, body: string, team?: string, report?: Report }} Article
 */

/** "HC Lány B – HC SKI Čnes 7 : 2" → "hc lany b hc ski cnes 7:2" (case, diacritics, dashes, score spacing). */
export const normalize = (/** @type {string} */ text) => text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
  .replace(/(\d+)\s*:\s*(\d+)/g, "$1:$2").replace(/[^a-z0-9:]+/g, " ").trim();

/** Normalized words of a Markdown body without images, links' targets and emphasis. */
const words = (/** @type {string} */ body) => normalize(body.replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\]\([^)]*\)/g, " ")).split(" ").filter(Boolean);

/** Word 3-grams of a body. */
export const shingles = (/** @type {string} */ body) => {
  const w = words(body);
  /** @type {Set<string>} */
  const out = new Set();
  for (let i = 0; i + 2 < w.length; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return out;
};

/** Jaccard similarity of two sets (1 = the same, 0 = nothing in common). */
export const similarity = (/** @type {Set<string>} */ a, /** @type {Set<string>} */ b) => {
  if (!a.size && !b.size) return 1;
  let common = 0;
  for (const x of a) if (b.has(x)) common++;
  return common / (a.size + b.size - common);
};

/** Bodies at least this long (in 3-grams) and this similar are the same article whatever the title. */
export const MIN_SHINGLES = 60;
export const MIN_SIMILARITY = 0.9;

/**
 * Why two articles are one article copied twice, or null.
 * @param {Article} a @param {Article} b
 * @param {Map<string, Set<string>>} [cache] shingles by article id
 * @returns {string | null}
 */
export const duplicateReason = (a, b, cache = new Map()) => {
  if (a.date.slice(0, 10) === b.date.slice(0, 10) && normalize(a.title) === normalize(b.title)) return "same date and title";
  const ra = a.report, rb = b.report;
  if (ra?.matchDate && ra.matchDate === rb?.matchDate && (a.team ?? "") === (b.team ?? "") && normalize(ra.opponent) === normalize(rb.opponent)
    && ra.score[0] === rb.score[0] && ra.score[1] === rb.score[1]) return "same game (date, opponent, score)";
  const sa = cache.get(a.id) ?? shingles(a.body), sb = cache.get(b.id) ?? shingles(b.body);
  cache.set(a.id, sa).set(b.id, sb);
  if (Math.min(sa.size, sb.size) >= MIN_SHINGLES && similarity(sa, sb) >= MIN_SIMILARITY) return "near-identical text";
  return null;
};

/**
 * Groups of duplicate articles (each with at least two ids, sorted), with the reasons found.
 * @param {Article[]} articles
 * @returns {{ ids: string[], reasons: string[] }[]}
 */
export const findDuplicates = (articles) => {
  /** @type {Map<string, string>} */
  const parent = new Map(articles.map((x) => [x.id, x.id]));
  const root = (/** @type {string} */ id) => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r) ?? r;
    return r;
  };
  /** @type {Map<string, Set<string>>} */
  const reasons = new Map();
  /** @type {Map<string, Set<string>>} */
  const cache = new Map();
  for (let i = 0; i < articles.length; i++) {
    for (let j = i + 1; j < articles.length; j++) {
      const a = /** @type {Article} */ (articles[i]), b = /** @type {Article} */ (articles[j]);
      const why = duplicateReason(a, b, cache);
      if (!why) continue;
      const ra = root(a.id), rb = root(b.id);
      const keep = ra < rb ? ra : rb, drop = ra < rb ? rb : ra;
      parent.set(drop, keep);
      reasons.set(keep, new Set([...(reasons.get(keep) ?? []), ...(reasons.get(drop) ?? []), why]));
    }
  }
  /** @type {Map<string, string[]>} */
  const groups = new Map();
  for (const x of articles) groups.set(root(x.id), [...(groups.get(root(x.id)) ?? []), x.id]);
  return [...groups].filter(([, ids]) => ids.length > 1)
    .map(([r, ids]) => ({ ids: ids.sort(), reasons: [...(reasons.get(r) ?? [])].sort() }))
    .sort((x, y) => (x.ids[0] ?? "").localeCompare(y.ids[0] ?? ""));
};

/**
 * Minimal frontmatter reader for the news files: one `key: value` per line, values written as JSON
 * (strings, report objects) or bare.
 * @param {string} id @param {string} text
 * @returns {Article}
 */
export const parseArticle = (id, text) => {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  /** @type {Record<string, unknown>} */
  const data = {};
  for (const line of (m?.[1] ?? "").split("\n")) {
    const i = line.indexOf(": ");
    if (i < 1) continue;
    const raw = line.slice(i + 2);
    try {
      data[line.slice(0, i)] = JSON.parse(raw);
    } catch {
      data[line.slice(0, i)] = raw;
    }
  }
  const str = (/** @type {unknown} */ v) => (typeof v === "string" ? v : String(v ?? ""));
  return {
    id, title: str(data.title), date: str(data.date), body: m?.[2] ?? text,
    ...(typeof data.team === "string" ? { team: data.team } : {}),
    ...(data.report && typeof data.report === "object" ? { report: /** @type {Report} */ (data.report) } : {}),
  };
};
