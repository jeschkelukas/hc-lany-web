// Lists competitions of the season archive without a usable table (no table on the old website,
// or HC Lány missing in it) in notes/migration-report.md, in its own section that is replaced on
// every run. Runs at the end of `npm run migrate`; the site shows "tabulka nedostupná" for them.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const dir = new URL("data/seasons/", root);
const ours = (t) => /^(hc\s+)?lány\b/i.test(t.trim());
const placements = JSON.parse(await readFile(new URL("data/manual/placements.json", root), "utf8").catch(() => '{"placements":[]}')).placements;
const rows = [];
for (const f of (await readdir(dir)).filter((x) => /^\d{4}-\d{2}\.json$/.test(x)).sort()) {
  const season = JSON.parse(await readFile(new URL(f, dir), "utf8"));
  for (const c of season.competitions ?? []) {
    if (!(c.matches ?? []).length && !(c.standings ?? []).length) continue;
    const st = c.standings ?? [];
    if (st.some((s) => ours(s.team))) continue;
    if (placements.some((p) => p.seasonId === season.id && p.competitionId === c.id && p.stages?.at(-1)?.place)) continue;
    const why = st.length ? `tabulka (${st.length} týmů) bez HC Lány: ${st.map((s) => s.team).join(", ")}` : "tabulka na starém webu chybí";
    rows.push(`| ${season.id} | ${c.team}${c.league ? ` · ${c.league}` : ""} | ${why} |`);
  }
}
const REPORT = new URL("notes/migration-report.md", root);
const report = await readFile(REPORT, "utf8").catch(() => "# Migration report\n");
const section = `<!-- archive-tables:start -->
## Umístění v archivu – tabulka nedostupná

Konečné umístění se počítá z archivních tabulek a z ručně doplněných údajů v \`data/manual/placements.json\`. U těchto soutěží umístění chybí, web proto ukazuje „tabulka nedostupná“ a bilanci spočítanou z odehraných zápasů. Doplnit lze v \`data/manual/placements.json\` (formát je popsaný v souboru).

| Sezóna | Tým · soutěž | Důvod |
| --- | --- | --- |
${rows.join("\n")}
<!-- archive-tables:end -->`;
const re = /<!-- archive-tables:start -->[\s\S]*<!-- archive-tables:end -->/;
const updated = re.test(report) ? report.replace(re, section) : `${report.trimEnd()}\n\n${section}\n`;
if (updated !== report) {
  await mkdir(new URL(".", REPORT), { recursive: true });
  await writeFile(REPORT, updated);
}
console.log(`report-archive: ${rows.length} competition(s) without a table`);
