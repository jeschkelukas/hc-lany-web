// Name normalisation: players ("Příjmení Jméno" → "Jméno Příjmení") and team names
// (our team → "HC Lány", ALL-CAPS opponents → normal capitalisation).

import { report } from "./util.mjs";

// Obvious typos on the old site (old → new); every applied fix is listed in the migration report.
const TEAM_TYPOS = { "Královice": "Kralovice", "Lokomotova": "Lokomotiva", "Solopysky": "Solopisky" };
const NAME_TYPOS = { "Bergamnn": "Bergmann" };
function fixWord(w, table, where) {
  const fixed = table[w];
  if (fixed) {
    report.add("Opravené překlepy", `${where}: „${w}“ → „${fixed}“`);
    return fixed;
  }
  return w;
}

// Common Czech/Slovak given names (male + a few female). Used to decide the order of a two-part name.
const GIVEN = new Set(
  `Adam Adolf Albert Aleš Alexandr Alexej Alois Antonín Arnošt Augustin Bedřich Blahoslav Bohdan Bohumil Bohumír
  Bohuslav Boris Bořivoj Břetislav Ctibor Čestmír Dalibor Daniel Dan David Denis Dominik Drahomír Drahoslav Dušan
  Eduard Emil Erik Evžen Ferdinand Filip František Gabriel Hubert Hynek Igor Ivan Ivo Ilja Jakub Jan Jaromír
  Jaroslav Jindřich Jiří Jonáš Josef Július Kamil Karel Kevin Kristián Kryštof Ladislav Leoš Libor Lubomír Luboš
  Lubor Luděk Ludvík Lukáš Lumír Marcel Marek Marian Martin Matěj Matouš Matyáš Michael Michal Mikuláš Milan Miloslav
  Miloš Miroslav Mojmír Nikolas Norbert Oldřich Ondřej Oskar Ota Otakar Otto Patrik Pavel Petr Přemysl Radek
  Radim Radomír Radovan René Richard Robert Robin Roman Rostislav Rudolf Samuel Sebastián Silvestr Slavomír Stanislav
  Svatopluk Šimon Štefan Štěpán Tadeáš Teodor Tibor Tobiáš Tomáš Vavřinec Václav Viktor Vilém Vít Vítězslav Vladimír
  Vladislav Vlastimil Vlastislav Vojtěch Vratislav Zbyněk Zdeněk Zdenek Jiri Tomas Lukas Ales Vaclav Matej Ondrej
  Jarmil Radoslav Zdenko Jozef Ján Peter Juraj Ľubomír Branislav Rastislav Miroslav Ondrej Dávid Patrick Thomas
  Kateřina Lucie Petra Jana Eva Lenka Tereza Barbora Veronika Martina Michaela Simona Klára Markéta Zuzana Hana Monika`
    .split(/\s+/)
    .filter(Boolean),
);
const GIVEN_LC = new Set([...GIVEN].map((g) => g.toLowerCase()));
export const isGiven = (w) => GIVEN_LC.has(w.toLowerCase().replace(/\.$/, ""));

const SUFFIX = /^(ml\.?|st\.?|nejml\.?|jr\.?|sr\.?|I{1,3}\.?)$/i;

/** "PŘÍJMENÍ" → "Příjmení" (keeps already mixed-case words, handles hyphens). */
export function titleCaseWord(w) {
  // Lower-case given names ("stanislav") get a capital letter.
  if (w.length > 1 && w === w.toLowerCase() && /^\p{Ll}/u.test(w) && !/^(ml|st)\.?$/.test(w)) return w.charAt(0).toUpperCase() + w.slice(1);
  if (w !== w.toUpperCase() || w.length <= 1) return w;
  return w
    .toLowerCase()
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("-");
}

/**
 * Normalise a player name to "First Last".
 * hint: "surname-first" if the column header says so ("Příjmení a jméno"), "given-first", or null.
 * Returns { name, swapped, ambiguous, note }.
 */
export function normalizePlayer(raw, hint = null) {
  let s = (raw || "")
    .replace(/[ \s]+/g, " ")
    .replace(/\s*[([](C|A|G|B)[)\]]/gi, "")
    .replace(/^[\d.]+\s+/, "") // leading rank "1. "
    .replace(/[*,;]+$/, "")
    .trim();
  if (!s) return { name: "", swapped: false, ambiguous: false };
  // Missing space between surname and given name ("HlavatýMichal").
  s = s.replace(/(\p{Ll})(\p{Lu}\p{Ll})/gu, "$1 $2");
  let parts = s.split(" ").filter(Boolean).map((w) => (/^(ml|st)\.?$/i.test(w) ? w.toLowerCase().replace(/\.?$/, ".") : titleCaseWord(w)));
  parts = parts.map((w) => fixWord(w, NAME_TYPOS, "jméno hráče"));
  const suffix = [];
  while (parts.length > 1 && SUFFIX.test(parts[parts.length - 1])) suffix.unshift(parts.pop());
  // Suffix placed in the middle ("Kestner ml. Jan").
  const midIdx = parts.findIndex((p) => SUFFIX.test(p));
  if (midIdx > 0) suffix.push(...parts.splice(midIdx, 1));
  let swapped = false;
  let ambiguous = false;
  if (parts.length === 2) {
    const [a, b] = parts;
    const aG = isGiven(a);
    const bG = isGiven(b);
    if (bG && !aG) {
      parts = [b, a];
      swapped = true;
    } else if (aG && !bG) {
      // already "First Last"
    } else if (hint === "surname-first") {
      parts = [b, a];
      swapped = true;
      ambiguous = aG && bG; // both look like given names ("Martin Pavel")
    } else {
      ambiguous = true;
    }
  } else if (parts.length === 3) {
    // "Novák Jan Petr"? or "Jan Novák Petr"? Move a trailing given name to the front.
    if (isGiven(parts[2]) && !isGiven(parts[0])) {
      parts = [parts[2], parts[0], parts[1]];
      swapped = true;
      ambiguous = true;
    } else if (!isGiven(parts[0])) ambiguous = true;
  }
  return { name: [...parts, ...suffix].join(" "), swapped, ambiguous };
}

// ---------------------------------------------------------------- teams

const ACRONYM = new Set(["HC", "HK", "SK", "TJ", "HT", "BNB", "AHC", "SKK", "ZS", "CNES", "MOP", "AMHL", "V&M", "HCM", "FK", "SC", "HS", "ŠHK", "VTJ", "MHC", "HSC", "SKI", "SHC", "JHC", "TJS", "ČZU", "AC", "OHL"]);

/** Does this cell name our team? */
export function isOurTeam(name) {
  const s = (name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ");
  return /(^|\s)lany(\s|$)/.test(s) && !/\bsk lany\b/.test(s) || /^hc lany/.test(s.trim());
}

/** Team label for our team in a competition: "HC Lány A" etc. from a raw cell. */
export function ourTeamSuffix(name) {
  const m = /l[aá]ny\s*[„"]?\s*(a|b|dorost|žáci|zaci|junior)\b/i.exec(name || "");
  return m ? m[1].toUpperCase() : null;
}

/** Normalise an opponent name: ALL-CAPS words → Capitalised, keep acronyms and numbers. */
export function normalizeTeam(name) {
  const s = (name || "").replace(/[ \s]+/g, " ").replace(/\s*\*+$/, "").trim();
  if (!s) return s;
  if (isOurTeam(s)) return "HC Lány";
  const words = s.split(" ").map((w) => fixWord(w, TEAM_TYPOS, "název soupeře"));
  const letters = s.replace(/[^\p{L}]/gu, "");
  const allCaps = letters && letters === letters.toUpperCase();
  if (!allCaps) {
    // Mixed case: only fix words that are fully upper-case and longer than an acronym, e.g. "SKI ČNES" stays.
    return words.join(" ");
  }
  return words
    .map((w, i) => {
      const bare = w.replace(/[.,()]/g, "");
      if (ACRONYM.has(bare) || /\d/.test(w) || bare.length <= 2 && i === 0) return w;
      if (/^[A-ZÁ-Ž]\.$/.test(w) || /[./]\p{L}/u.test(w)) return w; // initials, "B.A./Č.J."
      return titleCaseWord(w);
    })
    .join(" ");
}
