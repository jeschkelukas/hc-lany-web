// Player identities across seasons. Shared by the site build (src/lib/people.ts) and
// `npm run players` (scripts/players.mjs, which writes data/players/needs-review.json).
//
// Rules (never merge blindly):
// - Same name ignoring letter case and diacritics, in the same order → same person. When the
//   spellings differ beyond case (Štěpánovský / Štěpanovský) the merge is listed for review.
// - "ml." / "st." (junior / senior) are different people; a plain name next to a suffixed one
//   ("Jiří Švácha" and "Jiří Švácha ml.") is NOT merged and goes to review.
// - First and last name swapped ("Ondřej Jakub" / "Jakub Ondřej") → review, not merged.
// - Probable typos (one letter off in the surname or first name) → review, not merged.
// - data/players/identities.json holds the user's decisions: { merge: [[a, b]], separate: [[a, b]] };
//   a merge decision joins the names, a separate decision removes the pair from review.

/** @typedef {{ name: string, seasonId: string, competitionId: string, source: string }} Appearance */

const SUFFIX = /\s+(ml\.|st\.|jr\.|sr\.|nejml\.)$/i;

export const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const slugify = (s) => fold(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Display cleanup: collapse spaces, split "HlavatýMichal", capitalise words. */
export const cleanName = (name) => {
  const spaced = String(name).replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").replace(/\s+/g, " ").trim();
  return spaced.split(" ").map((w) => (/^(ml|st|jr|sr|nejml)\.$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
};

const levenshtein = (a, b) => {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
};

/**
 * @param {Appearance[]} appearances
 * @param {{ merge?: string[][], separate?: string[][] }} decisions
 */
export const buildIdentities = (appearances, decisions = {}) => {
  const review = [];
  const autoMerged = [];
  // 1. Group by folded name (case and diacritics ignored, order kept).
  const groups = new Map();
  for (const a of appearances) {
    const name = cleanName(a.name);
    if (!name || name.split(" ").length < 2 || name.length > 40) continue;
    const key = fold(name);
    if (!groups.has(key)) groups.set(key, { key, spellings: new Map(), appearances: [] });
    const g = groups.get(key);
    g.spellings.set(name, (g.spellings.get(name) ?? 0) + 1);
    g.appearances.push({ ...a, name });
  }
  // 2. The user's merge decisions join groups.
  const parent = new Map([...groups.keys()].map((k) => [k, k]));
  const find = (k) => (parent.get(k) === k ? k : find(parent.get(k)));
  for (const names of decisions.merge ?? []) {
    const keys = names.map((n) => fold(cleanName(n))).filter((k) => groups.has(k));
    for (const k of keys.slice(1)) parent.set(find(k), find(keys[0]));
  }
  const separated = new Set((decisions.separate ?? []).map((pair) => pair.map((n) => fold(cleanName(n))).sort().join("|")));
  const decided = (x, y) => separated.has([x, y].sort().join("|")) || find(x) === find(y);

  // 3. Review candidates between different groups.
  const keys = [...groups.keys()];
  const base = (k) => k.replace(SUFFIX, "");
  for (let i = 0; i < keys.length; i += 1) {
    for (let j = i + 1; j < keys.length; j += 1) {
      const x = keys[i];
      const y = keys[j];
      if (decided(x, y)) continue;
      const nameOf = (k) => [...groups.get(k).spellings.keys()][0];
      const wx = base(x).split(" ");
      const wy = base(y).split(" ");
      let reason = null;
      const bothSuffixed = SUFFIX.test(x) && SUFFIX.test(y);
      if (base(x) === base(y) && !bothSuffixed) reason = "stejné jméno, jednou s „ml.“/„st.“ – otec, nebo syn?";
      else if (wx.length === 2 && wy.length === 2 && wx[0] === wy[1] && wx[1] === wy[0]) reason = "přehozené jméno a příjmení";
      else if (wx.length === 2 && wy.length === 2) {
        const sameFirst = wx[0] === wy[0];
        const sameLast = wx[1] === wy[1];
        const dLast = levenshtein(wx[1], wy[1]);
        if (sameFirst && ((wx[1].length >= 5 && dLast === 1) || (wx[1].length >= 6 && dLast === 2))) reason = `příjmení se liší o ${dLast === 1 ? "jedno písmeno" : "dvě písmena"} (překlep?)`;
        else if (sameLast && wx[0].length >= 4 && levenshtein(wx[0], wy[0]) === 1) reason = "křestní jméno se liší o jedno písmeno (překlep?)";
      }
      if (reason) {
        const seasons = (k) => [...new Set(groups.get(k).appearances.map((a) => a.seasonId))].sort();
        review.push({ names: [nameOf(x), nameOf(y)], seasons: [seasons(x), seasons(y)], reason, decision: null });
      }
    }
  }

  // 4. People: one per group root; canonical spelling = the most recent one (current roster wins).
  const people = new Map();
  for (const [key, g] of groups) {
    const root = find(key);
    if (!people.has(root)) people.set(root, { appearances: [], spellings: new Map() });
    const p = people.get(root);
    p.appearances.push(...g.appearances);
    for (const [s, n] of g.spellings) p.spellings.set(s, (p.spellings.get(s) ?? 0) + n);
  }
  const used = new Set();
  const out = [...people.values()].map((p) => {
    const latest = [...p.appearances].sort((a, b) => (b.source === "gamestats") - (a.source === "gamestats") || b.seasonId.localeCompare(a.seasonId))[0];
    const name = latest.name;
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
