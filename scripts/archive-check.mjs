// Archive data check and repair (npm run archive:check; also the last step of npm run migrate).
// Goes through every season in data/seasons/ and:
//   1. fixes typos in scores of tables ("132::64", "132 : 64") from the raw cell, and lists scores,
//      results and scoring lines that still do not add up;
//   2. applies the hand-made corrections in data/manual/table-fixes.json (e.g. a duplicated row);
//   3. makes sure HC Lány is in every table of a competition it played: a missing row is computed
//      from the schedule (2 points a win, 1 a draw), the table re-sorted (points, goal difference)
//      and a note added under it;
// and writes the findings into notes/migration-report.md (section archive-checks). Idempotent.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";

const DIR = new URL("../data/seasons/", import.meta.url).pathname;
const REPORT = new URL("../notes/migration-report.md", import.meta.url).pathname;
const FIXES = new URL("../data/manual/table-fixes.json", import.meta.url).pathname;
const isOurs = (team) => /l[aá]ny/i.test(team ?? "");
const SCORE = /(\d+)\s*:+\s*(\d+)/;

const fixes = JSON.parse(await readFile(FIXES, "utf8").catch(() => '{"fixes":[]}')).fixes;
const found = { repaired: [], unmatched: [], scoring: [], computed: [], noScoreColumn: [] };

/** Our record from a competition's schedule. */
const recordOf = (matches) => {
  const r = { gp: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
  for (const m of matches) {
    if (!m.score) continue;
    const side = isOurs(m.home) ? 0 : isOurs(m.away) ? 1 : -1;
    if (side < 0) continue;
    const [f, a] = side === 0 ? m.score : [m.score[1], m.score[0]];
    r.gp += 1; r.gf += f; r.ga += a;
    if (f > a) r.w += 1; else if (f < a) r.l += 1; else r.d += 1;
  }
  return { ...r, pts: 2 * r.w + r.d };
};

const resort = (rows) => {
  rows.sort((a, b) => (b.pts ?? -1) - (a.pts ?? -1) || ((b.gf ?? 0) - (b.ga ?? 0)) - ((a.gf ?? 0) - (a.ga ?? 0)) || (b.gf ?? 0) - (a.gf ?? 0));
  rows.forEach((r, i) => { r.rank = i + 1; });
};

const files = (await readdir(DIR)).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).sort();
for (const file of files) {
  const seasonId = file.replace(".json", "");
  const path = DIR + file;
  const season = JSON.parse(await readFile(path, "utf8"));
  const before = JSON.stringify(season);
  const groups = [...season.competitions.map((c) => ({ c, label: c.team ?? c.id })), ...(season.tournaments ?? []).map((t) => ({ c: t, label: t.title }))];

  for (const { c, label } of groups) {
    const where = `${seasonId} · ${label}`;
    // 1. table scores from the raw cell
    for (const row of c.standings ?? []) {
      const rawScore = Object.entries(row.raw ?? {}).find(([k]) => /sk[oó]re|score|branky/i.test(k))?.[1];
      if (rawScore == null) continue;
      const m = SCORE.exec(rawScore);
      if (m && (row.gf == null || row.ga == null)) {
        row.gf = Number(m[1]); row.ga = Number(m[2]);
        found.repaired.push(`${where}: ${row.team} skóre „${rawScore}“ → ${row.gf}:${row.ga}`);
      } else if (m && !/^\s*\d+:\d+\s*$/.test(rawScore)) {
        found.repaired.push(`${where}: ${row.team} skóre „${rawScore}“ → ${row.gf}:${row.ga}`);
      } else if (!m && rawScore.trim()) found.unmatched.push(`${where}: tabulka, ${row.team}, skóre „${rawScore}“`);
    }
    if ((c.standings ?? []).length && (c.standings ?? []).every((r) => r.gf == null) && !(c.standings ?? []).some((r) => Object.keys(r.raw ?? {}).some((k) => /sk[oó]re|score|branky/i.test(k)))) {
      found.noScoreColumn.push(`${where}: tabulka bez sloupce skóre (jen body)`);
    }
    // schedule results that were written but not understood
    for (const m of c.matches ?? []) {
      if (!m.score && m.rawResult && /\d/.test(m.rawResult)) {
        const s = SCORE.exec(m.rawResult);
        if (s) { m.score = [Number(s[1]), Number(s[2])]; found.repaired.push(`${where}: zápas ${m.date ?? "?"} ${m.home} – ${m.away} „${m.rawResult}“ → ${m.score.join(":")}`); }
        else found.unmatched.push(`${where}: zápas ${m.date ?? "?"} ${m.home} – ${m.away}, výsledek „${m.rawResult}“`);
      }
    }
    // scoring lines where G + A ≠ B
    for (const p of c.scoring ?? []) {
      if (p.g != null && p.a != null && p.pts != null && p.g + p.a !== p.pts) found.scoring.push(`${where}: ${p.name} G ${p.g} + A ${p.a} ≠ B ${p.pts}`);
    }

    // 2. hand-made corrections
    for (const fx of fixes.filter((f) => f.seasonId === seasonId && f.competitionId === c.id)) {
      if (fx.replaceRow && c.standings) {
        const i = c.standings.findIndex((r) => r.team === fx.replaceRow.team && r.gf === fx.replaceRow.gf && r.ga === fx.replaceRow.ga);
        if (i >= 0) c.standings.splice(i, 1);
      }
      if (fx.note) c.standingsNote = fx.note;
    }

    // 3. HC Lány in the table
    const st = c.standings ?? [];
    const played = (c.matches ?? []).some((m) => m.score && (isOurs(m.home) || isOurs(m.away)));
    if (st.length && played && !st.some((r) => isOurs(r.team))) {
      const rec = recordOf(c.matches);
      st.push({ rank: null, team: c.team ?? "HC Lány", ...rec, raw: {}, computed: true });
      resort(st);
      const fx = fixes.find((f) => f.seasonId === seasonId && f.competitionId === c.id);
      c.standingsNote ??= fx?.note ?? "Řádek HC Lány je dopočten z rozpisu zápasů; v tabulce na starém webu chyběl.";
      const expected = fx?.expect;
      const ok = !expected || Object.entries(expected).every(([k, v]) => rec[k] === v);
      found.computed.push(`${where}: HC Lány dopočteno z rozpisu – ${rec.gp} z., ${rec.w}-${rec.d}-${rec.l}, ${rec.gf}:${rec.ga}, ${rec.pts} b. → ${st.find((r) => r.computed).rank}. místo${ok ? "" : ` (POZOR: neodpovídá očekávání ${JSON.stringify(expected)})`}`);
    }
    // already computed in an earlier run: report it again (the script is idempotent)
    else if (st.some((r) => r.computed)) {
      const r = st.find((x) => x.computed);
      found.computed.push(`${where}: HC Lány dopočteno z rozpisu – ${r.gp} z., ${r.w}-${r.d}-${r.l}, ${r.gf}:${r.ga}, ${r.pts} b. → ${r.rank}. místo`);
    }
  }
  // privacy: no private phone numbers in texts copied from the old site (the club's own number stays)
  const scrubbed = JSON.stringify(season).replace(/,?\s*na tel(?:efonu|\.)?\s*(?:\+420\s?)?\d{3}\s?\d{3}\s?\d{3}/g, "");
  if (scrubbed !== JSON.stringify(season)) Object.assign(season, JSON.parse(scrubbed));
  if (JSON.stringify(season) !== before) await writeFile(path, `${JSON.stringify(season, null, 2)}\n`);
}

// report section
const list = (items, empty = "- nic") => (items.length ? items.map((s) => `- ${s}`).join("\n") : empty);
const section = `<!-- archive-checks:start -->
## Kontrola archivních tabulek, rozpisů a bodování

Vygenerováno skriptem \`scripts/archive-check.mjs\` (spouští se i v \`npm run migrate\`).

### Opravené překlepy (zdvojená dvojtečka, mezery)
${list(found.repaired)}

### Nespárované hodnoty (zůstaly prázdné, ke kontrole)
${list(found.unmatched)}

### Dopočtené řádky HC Lány
${list(found.computed)}

### Bodování: G + A ≠ B
${list(found.scoring)}

### Tabulky bez skóre
${list(found.noScoreColumn)}
<!-- archive-checks:end -->`;
let report = await readFile(REPORT, "utf8").catch(() => "# Migration report\n");
report = /<!-- archive-checks:start -->[\s\S]*<!-- archive-checks:end -->/.test(report)
  ? report.replace(/<!-- archive-checks:start -->[\s\S]*<!-- archive-checks:end -->/, section)
  : `${report.trimEnd()}\n\n${section}\n`;
await mkdir(new URL("../notes/", import.meta.url), { recursive: true });
await writeFile(REPORT, report);
console.log(`archive-check: ${found.repaired.length} repaired, ${found.unmatched.length} unmatched, ${found.computed.length} computed rows, ${found.scoring.length} scoring mismatches`);
