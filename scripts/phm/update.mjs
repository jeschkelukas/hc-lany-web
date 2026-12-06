// npm run phm:update — current-season PHM Cup stats of HC Lány players who also play in the PHM Cup
// (Prague amateur league; stats served by the HMS/Wootera public API behind phmcup.cz embeds).
//
// Config: data/players/phm.json (competition, API base, confirmed player mapping slug → PHM player ids).
// Output: data/players/external.json — only the rows of the current PHM season of mapped players are
// (re)written: one row per team × division × stage (regular season, play-off, other phases such as
// "Pohár naděje"). Other rows are never touched; honours already present on a rewritten row are kept.
// Idempotent: the file is written only when a row actually changed.
//
// CI safety: every request times out after `timeoutMs` (15 s); any network/data problem prints a warning
// and exits 0 without writing. The script runs at most once per `minIntervalHours` (20 h) — the last
// successful run is kept in data/players/phm-state.json; `--force` bypasses the check.
// `--dry-run` prints what would change without writing anything. PHM_API_BASE overrides the API base URL.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = new URL("../../", import.meta.url).pathname;
const CONFIG = join(ROOT, "data/players/phm.json");
const EXTERNAL = join(ROOT, "data/players/external.json");
const STATE = join(ROOT, "data/players/phm-state.json");
const UA = "hc-lany-web phm update";

const readJson = (f, fallback) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : fallback);
const writeJson = (f, v) => writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
const round2 = (n) => Math.round(n * 100) / 100;
export const norm = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** "2026-2027" → "2026/27" */
export const seasonLabel = (name) => {
  const m = /^(\d{4})\s*[-/]\s*(\d{2,4})$/.exec(String(name).trim());
  return m ? `${m[1]}/${m[2].slice(-2)}` : String(name);
};

/** "SUPER divize 22-23" → "Super", "HOBBY FIRE" → "Hobby Fire", "Top divize 21-22" → "Top". */
export const divisionLabel = (groupName) => {
  const base = String(groupName).replace(/\s+\d{2}-\d{2}$/, "").replace(/\s*divize\s*/i, " ").trim();
  return base.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, sp, ch) => sp + ch.toUpperCase()).replace(/\bPhm\b/g, "PHM");
};

/** Phase → stage: "regular" | "playoff" | other phase label (e.g. "Pohár naděje"). */
export const phaseStage = (phaseName) => {
  const n = norm(phaseName);
  if (/zakladni/.test(n)) return "regular";
  if (/play ?-?off|predkolo/.test(n)) return "playoff";
  const label = String(phaseName).replace(/\s+\d{2}-\d{2}$/, "").replace(/\s+\d{4}$/, "").trim();
  return label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
};

export const leagueName = (competitionName, groupName, stage) => {
  const div = divisionLabel(groupName);
  const base = norm(div) === "ostatni" ? `${competitionName} – ostatní zápasy` : `${competitionName} – ${div} divize`;
  if (stage === "regular") return base;
  if (stage === "playoff") return `${base} – play-off`;
  return `${base} – ${stage}`;
};

const STAGE_ORDER = (stage) => (stage === "regular" ? 0 : stage === "playoff" ? 1 : 2);

export const embedUrl = (cfg, kind, competitionId, seasonId, groupId, phaseId) =>
  `${cfg.embedBase}/${kind}?lang=cs&competitionIds=${competitionId}&seasonId=${seasonId}&groupId=${groupId}&phaseId=${phaseId}`;

/**
 * Builds external.json rows from per-phase stats.
 * phases: [{ competitionId, competitionName, seasonId, seasonName, groupId, groupName, phaseId, phaseName, players: [...], goalies: [...] }]
 * ids: Set of PHM PlayerIds of one HC Lány player. Returns rows sorted by stage.
 */
export const buildRows = (cfg, phases, ids) => {
  const acc = new Map();
  for (const ph of phases) {
    const stage = phaseStage(ph.phaseName);
    for (const [kind, list] of [["P", ph.players], ["G", ph.goalies]]) {
      for (const p of list ?? []) {
        if (!ids.has(p.PlayerId)) continue;
        const key = `${p.TeamId}|${ph.groupId}|${stage}`;
        const r = acc.get(key) ?? {
          season: seasonLabel(ph.seasonName), club: String(p.Team).trim(), league: leagueName(ph.competitionName, ph.groupName, stage), stage,
          skater: null, goalie: null, sources: [],
        };
        if (kind === "P") {
          const s = (r.skater ??= { gp: 0, g: 0, a: 0, pts: 0, pim: 0 });
          s.gp += p.GP ?? 0; s.g += p.G ?? 0; s.a += p.A ?? 0; s.pts += p.P ?? 0; s.pim += Number(p.PIM ?? 0);
        } else {
          const s = (r.goalie ??= { gp: 0, ga: 0, svs: 0, pim: 0 });
          s.gp += p.GP ?? 0; s.ga += p.GA ?? 0; s.svs += p.Svs ?? 0; s.pim += Number(p.PIM ?? 0);
        }
        const url = embedUrl(cfg, kind === "P" ? "players_stats" : "goalies_stats", ph.competitionId, ph.seasonId, ph.groupId, ph.phaseId);
        if (!r.sources.includes(url)) r.sources.push(url);
        acc.set(key, r);
      }
    }
  }
  return [...acc.values()]
    .sort((x, y) => STAGE_ORDER(x.stage) - STAGE_ORDER(y.stage) || x.league.localeCompare(y.league) || x.club.localeCompare(y.club))
    .flatMap((r) => {
      const gk = r.goalie && r.goalie.gp > 0 ? r.goalie : null;
      const sk = r.skater && r.skater.gp > 0 ? r.skater : null;
      const goalieFields = (g) => ({
        gaa: round2(g.ga / g.gp),
        svp: g.svs + g.ga > 0 ? round2((g.svs / (g.svs + g.ga)) * 100) : null,
      });
      const base = { season: r.season, club: r.club, league: r.league };
      const skaterRow = (s, g) => ({ ...base, gp: s.gp, g: s.g, a: s.a, pts: s.pts, pim: round2(s.pim), ...(g ? goalieFields(g) : { gaa: null, svp: null }), sources: r.sources });
      const goalieRow = (g) => ({ ...base, gp: g.gp, g: null, a: null, pts: null, pim: round2(g.pim), ...goalieFields(g), sources: r.sources.filter((u) => u.includes("/goalies_stats")) });
      // PHM lists a goalie in the skater table too (same games) → one row. Different game counts mean
      // separate records/appearances (e.g. a skater who once stood in goal) → two rows.
      if (sk && gk) return sk.gp === gk.gp ? [skaterRow(sk, gk)] : [{ ...skaterRow(sk, null), sources: r.sources.filter((u) => u.includes("/players_stats")) }, goalieRow(gk)];
      if (sk) return [skaterRow(sk, null)];
      if (gk) return [goalieRow(gk)];
      return [];
    });
};

// Rows this script owns: PHM rows sourced from the stats tables. Rows counted by hand from game reports
// (sources point to /embed/games or /embed/game) are left alone.
const isPhmRow = (e, cfg) =>
  typeof e.league === "string" && e.league.startsWith(cfg.competitionName ?? "PHM Cup") &&
  (e.sources ?? []).some((u) => /\/embed\/(players|goalies)_stats\?/.test(u)) &&
  !(e.sources ?? []).some((u) => /\/embed\/games?\?/.test(u));

/**
 * Replaces the PHM rows of `season` in `entries` with `rows` (honours of a row with the same club and
 * league are carried over). Returns a new array; when `rows` is empty the entries are returned unchanged.
 */
export const mergeSeasonRows = (cfg, entries, season, rows) => {
  if (!rows.length) return entries;
  const old = entries.filter((e) => e.season === season && isPhmRow(e, cfg));
  const withHonours = rows.map((r) => {
    const prev = old.find((e) => e.club === r.club && e.league === r.league);
    return prev?.honours ? { ...r, honours: prev.honours } : r;
  });
  const firstOld = entries.findIndex((e) => e.season === season && isPhmRow(e, cfg));
  const rest = entries.filter((e) => !(e.season === season && isPhmRow(e, cfg)));
  // where the old rows were; otherwise after the last row of the same or an earlier season
  let at = firstOld >= 0 ? firstOld : rest.findIndex((e) => String(e.season) > season);
  if (at < 0) at = rest.length;
  return [...rest.slice(0, at), ...withHonours, ...rest.slice(at)];
};

const fetchJson = async (cfg, path) => {
  const r = await fetch(`${cfg.apiBase}${path}`, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(cfg.timeoutMs ?? 15_000) });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
};

/** The season running today (startDate ≤ today ≤ endDate), else the latest season that has started. */
export const pickCurrentSeason = (seasons, today) => {
  const started = seasons.filter((s) => s.startDate && s.startDate <= today).sort((a, b) => b.startDate.localeCompare(a.startDate));
  return started.find((s) => !s.endDate || today <= s.endDate) ?? started[0] ?? null;
};

/** Per-phase stats of one season of one competition (two requests per phase). */
export const fetchSeasonPhases = async (cfg, competition, season) => {
  const phases = [];
  for (const g of season.Groups ?? []) {
    for (const p of g.Phases ?? []) {
      const [players, goalies] = await Promise.all([
        fetchJson(cfg, `/playersStats?phaseId=${p.phaseId}`),
        fetchJson(cfg, `/goaliesStats?phaseId=${p.phaseId}`),
      ]);
      if (!Array.isArray(players) || !Array.isArray(goalies)) throw new Error(`unexpected stats payload for phase ${p.phaseId}`);
      phases.push({
        competitionId: competition.competitionId, competitionName: cfg.competitionName ?? competition.name,
        seasonId: season.seasonId, seasonName: season.name, groupId: g.groupId, groupName: g.name,
        phaseId: p.phaseId, phaseName: p.name, players, goalies,
      });
    }
  }
  return phases;
};

const main = async () => {
  const args = new Set(process.argv.slice(2));
  const force = args.has("--force");
  const dryRun = args.has("--dry-run");
  const cfg = readJson(CONFIG, null);
  if (!cfg) { console.warn("phm: data/players/phm.json missing, nothing to do"); return; }
  if (process.env.PHM_API_BASE) cfg.apiBase = process.env.PHM_API_BASE; // testing / mirror override
  const state = readJson(STATE, {});
  const minMs = (cfg.minIntervalHours ?? 20) * 3_600_000;
  if (!force && state.lastSuccess && Date.now() - Date.parse(state.lastSuccess) < minMs) {
    console.log(`phm: last successful run ${state.lastSuccess} is less than ${cfg.minIntervalHours ?? 20} h ago, skipping (use --force)`);
    return;
  }
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" }).format(new Date());
  const players = (cfg.players ?? []).filter((p) => p.watch !== false && p.phmPlayerIds?.length);

  const info = await fetchJson(cfg, `/competitionInfo?competitionIds=${cfg.competitionIds.join(",")}`);
  const competitions = info?.Competitions;
  if (!Array.isArray(competitions) || !competitions.length) throw new Error("competitionInfo returned no competitions");

  const phases = [];
  const seasonsDone = [];
  for (const c of competitions) {
    const pinned = cfg.currentSeasonId ? c.Seasons.find((s) => s.seasonId === cfg.currentSeasonId) : null;
    const season = pinned ?? pickCurrentSeason(c.Seasons ?? [], today);
    if (!season) { console.warn(`phm: no current season found for ${c.name}`); continue; }
    phases.push(...(await fetchSeasonPhases(cfg, c, season)));
    seasonsDone.push(`${c.name} ${seasonLabel(season.name)}`);
  }
  if (!phases.length) throw new Error("no phases fetched");
  const totalRows = phases.reduce((n, p) => n + p.players.length, 0);
  if (totalRows === 0) { console.warn(`phm: ${seasonsDone.join(", ")} has no player stats yet, nothing to update`); }

  const external = readJson(EXTERNAL, {});
  let changed = 0;
  const knownIds = new Set(players.flatMap((p) => p.phmPlayerIds));
  for (const pl of players) {
    const ids = new Set(pl.phmPlayerIds);
    // PHM sometimes creates a second record for the same person — report same-name records we do not map.
    const names = new Set([pl.name, ...(pl.phmNames ?? [])].map(norm));
    for (const ph of phases) for (const p of [...ph.players, ...ph.goalies]) {
      if (!knownIds.has(p.PlayerId) && names.has(norm(`${p.FirstName} ${p.LastName}`))) console.log(`phm: note — unmapped PHM record "${p.FirstName} ${p.LastName}" (${p.Team}, id ${p.PlayerId}) has the name of ${pl.slug}; add the id to phm.json if it is the same player`);
    }
    const rows = buildRows(cfg, phases, ids);
    if (!rows.length) continue;
    const bySeason = Map.groupBy ? Map.groupBy(rows, (r) => r.season) : rows.reduce((m, r) => m.set(r.season, [...(m.get(r.season) ?? []), r]), new Map());
    const person = external[pl.slug] ?? { name: pl.name, entries: [], sources: [] };
    let entries = person.entries ?? [];
    for (const [season, seasonRows] of bySeason) entries = mergeSeasonRows(cfg, entries, season, seasonRows);
    if (JSON.stringify(entries) === JSON.stringify(person.entries ?? [])) continue;
    const sources = [...(person.sources ?? [])];
    for (const e of entries) for (const u of e.sources ?? []) if (!sources.includes(u)) sources.push(u);
    external[pl.slug] = { ...person, entries, sources, checkedAt: today };
    changed++;
    console.log(`phm: ${pl.slug} — ${rows.map((r) => `${r.season} ${r.club} (${r.league}) ${r.gp} GP ${r.g ?? "-"}+${r.a ?? "-"}`).join("; ")}`);
  }

  if (dryRun) { console.log(`phm: dry run, ${changed} player(s) would change`); return; }
  if (changed) { writeJson(EXTERNAL, external); console.log(`phm: updated ${changed} player(s) in data/players/external.json (${seasonsDone.join(", ")})`); }
  else console.log(`phm: no changes (${seasonsDone.join(", ")})`);
  writeJson(STATE, { lastSuccess: new Date().toISOString(), seasons: seasonsDone, playersChanged: changed });
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.on("unhandledRejection", (e) => { console.warn(`phm: warning — ${e?.message ?? e}`); process.exit(0); });
  main().catch((e) => { console.warn(`phm: warning — update skipped: ${e?.message ?? e}`); process.exitCode = 0; });
}
