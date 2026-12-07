// @ts-check
// Player identities across seasons. Shared by the site build (src/lib/people.ts) and
// `npm run players` (scripts/players.mjs, which writes notes/needs-review.json). Plain JavaScript
// with JSDoc types (checked by `npm run typecheck`) because that Node script imports it directly.
//
// Rules (never merge blindly):
// - Same name ignoring letter case and diacritics, in the same order → same person. When the
//   spellings differ beyond case (Štěpánovský / Štěpanovský) the merge is listed for review.
// - "ml." / "st." (junior / senior) are different people; a plain name next to a suffixed one
//   ("Jiří Švácha" and "Jiří Švácha ml.") is NOT merged and goes to review.
// - First and last name swapped ("Ondřej Jakub" / "Jakub Ondřej") → review, not merged.
// - Probable typos (one letter off in the surname or first name) → review, not merged.
// - data/players/identities.json holds the user's decisions: { merge: [[a, b]], separate: [[a, b]] };
//   a merge decision joins the names (its first name is the spelling shown everywhere), a separate
//   decision removes the pair from review.

/** @typedef {{ name: string, seasonId: string, competitionId: string, source: string }} Appearance */
/** @typedef {{ merge?: string[][], separate?: string[][] }} Decisions */
/** @typedef {{ slug: string, name: string, aliases: string[], appearances: Appearance[] }} Identity */
/** @typedef {{ names: [string, string], seasons: [string[], string[]], reason: string, decision: null }} ReviewItem */
/** @typedef {{ name: string, variants: string[], seasons: string[] }} AutoMerge */
/** @typedef {{ key: string, spellings: Map<string, number>, appearances: Appearance[] }} NameGroup */

const SUFFIX = /\s+(ml\.|st\.|jr\.|sr\.|nejml\.)$/i;

/** @param {string} s */
export const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** @param {string} s */
export const slugify = (s) => fold(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Display cleanup: collapse spaces, split "HlavatýMichal", capitalise words.
 * @param {unknown} name
 */
export const cleanName = (name) => {
  const spaced = String(name).replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").replace(/\s+/g, " ").trim();
  return spaced.split(" ").map((w) => (/^(ml|st|jr|sr|nejml)\.$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
};

/**
 * Edit distance, cut off at 3 when the lengths alone differ by more than 2.
 * @param {string} a
 * @param {string} b
 */
export const levenshtein = (a, b) => {
  if (Math.abs(a.length - b.length) > 2) return 3;
  // Row by row: `prev` is row i - 1 of the classic (a.length + 1) × (b.length + 1) table.
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length] ?? 0;
};

/**
 * @param {Appearance[]} appearances
 * @param {Decisions} decisions
 * @returns {{ people: Identity[], review: ReviewItem[], autoMerged: AutoMerge[] }}
 */
export const buildIdentities = (appearances, decisions = {}) => {
  /** @type {ReviewItem[]} */
  const review = [];
  /** @type {AutoMerge[]} */
  const autoMerged = [];
  // 1. Group by folded name (case and diacritics ignored, order kept).
  /** @type {Map<string, NameGroup>} */
  const groups = new Map();
  for (const a of appearances) {
    const name = cleanName(a.name);
    if (!name || name.split(" ").length < 2 || name.length > 40) continue;
    const key = fold(name);
    let g = groups.get(key);
    if (!g) {
      g = { key, spellings: new Map(), appearances: [] };
      groups.set(key, g);
    }
    g.spellings.set(name, (g.spellings.get(name) ?? 0) + 1);
    g.appearances.push({ ...a, name });
  }
  // 2. The user's merge decisions join groups.
  const parent = new Map([...groups.keys()].map((k) => [k, k]));
  /** @param {string} k @returns {string} */
  const find = (k) => {
    const p = parent.get(k);
    return p === undefined || p === k ? k : find(p);
  };
  for (const names of decisions.merge ?? []) {
    const keys = names.map((n) => fold(cleanName(n))).filter((k) => groups.has(k));
    const [first] = keys;
    if (first === undefined) continue;
    for (const k of keys.slice(1)) parent.set(find(k), find(first));
  }
  const separated = new Set((decisions.separate ?? []).map((pair) => pair.map((n) => fold(cleanName(n))).sort().join("|")));
  /** @param {string} x @param {string} y */
  const decided = (x, y) => separated.has([x, y].sort().join("|")) || find(x) === find(y);

  // 3. Review candidates between different groups.
  const keys = [...groups.keys()];
  /** @param {string} k */
  const base = (k) => k.replace(SUFFIX, "");
  /** @param {string} k */
  const nameOf = (k) => [...(groups.get(k)?.spellings.keys() ?? [])][0] ?? "";
  /** @param {string} k */
  const seasons = (k) => [...new Set((groups.get(k)?.appearances ?? []).map((a) => a.seasonId))].sort();
  keys.forEach((x, i) => {
    for (const y of keys.slice(i + 1)) {
      if (decided(x, y)) continue;
      const wx = base(x).split(" ");
      const wy = base(y).split(" ");
      const [x0 = "", x1 = ""] = wx;
      const [y0 = "", y1 = ""] = wy;
      let reason = null;
      const bothSuffixed = SUFFIX.test(x) && SUFFIX.test(y);
      if (base(x) === base(y) && !bothSuffixed) reason = "stejné jméno, jednou s „ml.“/„st.“ – otec, nebo syn?";
      else if (wx.length === 2 && wy.length === 2 && x0 === y1 && x1 === y0) reason = "přehozené jméno a příjmení";
      else if (wx.length === 2 && wy.length === 2) {
        const sameFirst = x0 === y0;
        const sameLast = x1 === y1;
        const dLast = levenshtein(x1, y1);
        if (sameFirst && ((x1.length >= 5 && dLast === 1) || (x1.length >= 6 && dLast === 2))) reason = `příjmení se liší o ${dLast === 1 ? "jedno písmeno" : "dvě písmena"} (překlep?)`;
        else if (sameLast && x0.length >= 4 && levenshtein(x0, y0) === 1) reason = "křestní jméno se liší o jedno písmeno (překlep?)";
      }
      if (reason) review.push({ names: [nameOf(x), nameOf(y)], seasons: [seasons(x), seasons(y)], reason, decision: null });
    }
  });

  // 4. People: one per group root; canonical spelling = the most recent one (current roster wins).
  /** @type {Map<string, { appearances: Appearance[], spellings: Map<string, number> }>} */
  const people = new Map();
  for (const [key, g] of groups) {
    const root = find(key);
    let p = people.get(root);
    if (!p) {
      p = { appearances: [], spellings: new Map() };
      people.set(root, p);
    }
    p.appearances.push(...g.appearances);
    for (const [s, n] of g.spellings) p.spellings.set(s, (p.spellings.get(s) ?? 0) + n);
  }
  /** @type {Set<string>} */
  const used = new Set();
  // A merge decision's first name is the confirmed spelling.
  const chosen = new Map((decisions.merge ?? []).flatMap(([first]) => {
    const key = first ? fold(cleanName(first)) : "";
    return first && groups.has(key) ? [[find(key), cleanName(first)]] : [];
  }));
  const out = [...people.entries()].map(([root, p]) => {
    const latest = [...p.appearances].sort((a, b) => Number(b.source === "gamestats") - Number(a.source === "gamestats") || b.seasonId.localeCompare(a.seasonId))[0];
    const name = chosen.get(root) ?? latest?.name ?? "";
    const spellings = [...p.spellings.keys()];
    const variants = spellings.filter((s) => s !== name && s.toLowerCase() !== name.toLowerCase());
    if (variants.length) autoMerged.push({ name, variants, seasons: [...new Set(p.appearances.map((a) => a.seasonId))].sort() });
    let slug = slugify(name);
    for (let n = 2; used.has(slug); n += 1) slug = `${slugify(name)}-${n}`;
    used.add(slug);
    return { slug, name, aliases: [...new Set([name, ...spellings])], appearances: p.appearances };
  }).sort((a, b) => a.name.localeCompare(b.name, "cs"));
  return { people: out, review, autoMerged };
};
