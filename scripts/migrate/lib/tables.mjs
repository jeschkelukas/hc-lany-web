// Table analysis for the season archive: find the title and header rows of an old HTML table,
// classify it (schedule, standings, scoring, goalies, roster, training, other) and map columns.
import { tableGrid, findAll, absUrl, text } from "./html.mjs";

export const norm = (s) =>
  (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9.:#+/ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Header keywords (accent-free, lower-case).
const HEADER_WORDS =
  /^(c\.?|cislo( dresu| drezu)?|#|post|pozice|jmeno.*|prijmeni.*|hrac|hraci|datum.*|termin|cas|ca:s|zacatek|misto|stadion|domaci|hoste|tym|vysledek|vysl\.?|skore|score|kolo|c\.? ?utk\.?|kdo.*s kym|zapas(y)?|utk\.?|pocet.*|z|zap\.?|g|a|b|kb|body|bod|goly|gol|branky|asist.*|nahravky|tresty|trest|vylouceni|tm|trestne minuty|pim|poradi|por\.?|muzstvo|druzstvo|vyhr.*|v|r|p|remiz.*|prohr.*|porazk.*|drzeni hole|hul|narozen.*|datum narozeni|rok narozeni|registrovan|prumer.*|obdrzen.*|chytane.*|nuly|ciste konto|uspesnost.*|minuty|celkem|treti.*|vyhry v pp.*|prohry v pp.*|vpp|ppp|vsn|psn|v pp|p pp|body\/zapas|\+\/-|poradatel|poznamka|pozn\.?|trener|treninky|den|od|do|led|zimni stadion|souper|vysledky)$/;

const isNum = (s) => /^-?\d+([.,]\d+)?\.?$/.test(s.trim());

/** Analyse a <table>: returns { title, headerRow, header, rows, links, kind, cols }. */
export function analyzeTable(table, { pageLabel = "", baseUrl } = {}) {
  const { rows: grid, cells } = tableGrid(table);
  const rows = [];
  const rowLinks = [];
  for (let i = 0; i < grid.length; i++) {
    const r = grid[i].map((c) => c.replace(/[ \s]+/g, " ").trim());
    // Links per cell (for match reports in result cells).
    const links = cells[i].map((td) => {
      if (!td) return null;
      const a = findAll(td, "a")[0];
      if (!a || !a.attrs.href) return null;
      return { href: absUrl(a.attrs.href, baseUrl || "https://hclany.estranky.cz/"), text: text(a) };
    });
    rows.push(r);
    rowLinks.push(links);
  }
  // Drop empty rows but remember link alignment.
  const data = [];
  for (let i = 0; i < rows.length; i++) if (rows[i].some((c) => c)) data.push({ cells: rows[i], links: rowLinks[i] });
  // Drop columns that are empty in every row.
  const width = Math.max(0, ...data.map((r) => r.cells.length));
  const keepCols = [...Array(width).keys()].filter((c) => data.some((r) => (r.cells[c] || "").trim()));
  for (const r of data) {
    r.cells = keepCols.map((c) => r.cells[c] ?? "");
    r.links = keepCols.map((c) => r.links[c] ?? null);
  }
  // Collapse duplicated cells created by colspan (title rows).
  const titles = [];
  let headerIdx = -1;
  for (let i = 0; i < Math.min(data.length, 8); i++) {
    const nonEmpty = data[i].cells.filter((c) => c);
    const headerish = nonEmpty.filter((c) => HEADER_WORDS.test(norm(c).replace(/[.:]$/, ""))).length;
    if (nonEmpty.length >= 2 && headerish >= Math.max(2, Math.ceil(nonEmpty.length * 0.5))) {
      headerIdx = i;
      break;
    }
    if (nonEmpty.length === 1 && headerIdx < 0 && !looksLikeDataRow(data[i].cells) && !/(\d+|\b[IVX]+)\s*\.\s*(kolo|turnaj)/i.test(nonEmpty[0])) titles.push(nonEmpty[0]);
    else break;
  }
  const header = headerIdx >= 0 ? data[headerIdx].cells : null;
  const body = data.slice(headerIdx >= 0 ? headerIdx + 1 : titles.length);
  const kind = classify(header, body, pageLabel, titles.join(" "));
  return { title: titles.join(" – "), header, body, kind, width: keepCols.length };
}

function looksLikeDataRow(cells) {
  const nonEmpty = cells.filter((c) => c);
  return nonEmpty.length === 1 && /^\d{1,2}\s*:\s*\d{1,2}$/.test(nonEmpty[0]);
}

function classify(header, body, pageLabel, title) {
  const h = (header || []).map((c) => norm(c));
  const has = (re) => h.some((c) => re.test(c));
  const label = norm(pageLabel + " " + title);
  if (/ucast|potvrz/.test(label)) return "other";
  if (header) {
    if ((has(/^domaci/) && has(/^hoste/)) || has(/kdo.*s kym/) || (h.filter((c) => c === "tym").length >= 2)) return "schedule";
    if (has(/obdrzen|prumer|uspesnost|ciste konto|nuly|chytane/)) return "goalies";
    if (has(/^(muzstvo|druzstvo|tym)$/) && has(/^body|^bod/) && has(/vyhr|^v$|pocet|zapas|utk/)) return "standings";
    if (has(/^(goly|gol|branky|g)$/) && has(/asist|nahravk|^a$|^body|^b$/)) return "scoring";
    if (has(/^(vysledek|vysl\.?|skore)$/) && has(/^datum|^termin/)) return "schedule";
    if (has(/^(kolo|datum|termin)/) && /rozpis|rozlosovani|zapas|utkani|turnaj/.test(label) && !/trenink/.test(label)) return "schedule";
    if (/trenink/.test(label) && has(/^datum|^den|^cas|^termin/)) return "training";
    if (has(/jmeno|prijmeni|hrac/) && (has(/^post|pozice|cislo|drzeni|^c\.?$|^#$/) || /soupiska/.test(label))) return "roster";
    if (has(/^(goly|branky|body)$/) && has(/jmeno|prijmeni/)) return "scoring";
  }
  if (/soupiska/.test(label)) return "roster";
  if (/bodovani|produktivita/.test(label)) return "scoring";
  if (/rozpis|rozlosovani|zapas|utkani/.test(label) && !/trenink/.test(label)) return "schedule";
  if (/tabulka|umisteni|poradi|vysledky/.test(label)) return "standings";
  if (/trenink/.test(label)) return "training";
  return "other";
}

/** Find the column index whose header matches re (first match), or -1. */
export function col(header, re, from = 0) {
  if (!header) return -1;
  for (let i = from; i < header.length; i++) if (re.test(norm(header[i]))) return i;
  return -1;
}

export { isNum };
