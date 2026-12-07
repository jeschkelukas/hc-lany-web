// @ts-check
// Shared helpers for reading the public GameStats pages (https://mini.gamestats.cz/i/bnb-cup).
// The markup changes from time to time, so parsers look up columns by their header where they can
// and every caller treats a failed parse as "keep the previous data".

/** @typedef {[number, number]} Score [home, away] goals */

export const GAMESTATS = "https://mini.gamestats.cz/i/bnb-cup";
export const TEAM = "HC Lány";

/** @param {string} s */
export const decode = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** @param {string} s */
export const slug = (s) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** @param {string} s */
export const stripTags = (s) => decode(s.replace(/<[^>]+>/g, "").trim());

/** @param {string} row @returns {string[]} */
export const cellsOf = (row) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1] ?? "");
/** @param {string} table @returns {string[]} */
export const rowsOf = (table) => [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1] ?? "");

// Kick-offs are kept as "YYYY-MM-DD HH:MM" strings: sortable and free of time-zone shifts.
/** @param {string} text @returns {string | null} */
export const toKey = (text) => {
  const m = text.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})\s+(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const [, d = "", mo = "", y = "", h = "", mi = ""] = m;
  return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")} ${h.padStart(2, "0")}:${mi}`;
};

/** @param {string} text @returns {Score | null} */
export const parseScore = (text) => {
  const m = text.match(/(\d+)\s*:\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2])] : null;
};

// Detail slug of a game, unchanged from the old widgets: "<date>-<opponent>", e.g. 2026-12-04-rynholec.
/** @param {{ kickoff: string, home: string, away: string }} m */
export const matchSlug = (m) => `${m.kickoff.slice(0, 10)}-${slug(m.home === TEAM ? m.away : m.home)}`;

/**
 * Narrows a game to one with a kick-off time (the same test as a plain `.filter((m) => m.kickoff)`).
 * @template {{ kickoff: string | null }} T
 * @param {T} m
 * @returns {m is T & { kickoff: string }}
 */
export const hasKickoff = (m) => Boolean(m.kickoff);

// Runs async jobs a few at a time with a pause between batches (be gentle with GameStats).
/**
 * @template T, R
 * @param {T[]} items
 * @param {number} size
 * @param {(item: T) => Promise<R>} job
 * @param {number} [pauseMs]
 * @returns {Promise<R[]>}
 */
export const inBatches = async (items, size, job, pauseMs = 300) => {
  /** @type {R[]} */
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(job))));
    if (i + size < items.length) await new Promise((r) => setTimeout(r, pauseMs));
  }
  return out;
};

/** @param {string} url */
export const download = async (url) => {
  const res = await fetch(url, { headers: { "User-Agent": "hc-lany-web data update" } });
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.text();
};

/**
 * The message of a caught value (`catch (error)` may hold anything, not only an Error).
 * @param {unknown} error
 */
export const errorMessage = (error) => (error instanceof Error ? error.message : String(error));
