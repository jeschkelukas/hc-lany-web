// Seasons from 2004/05 to today in one shape: archived seasons migrated from the old website
// (data/seasons/<id>.json, with the club archive applied: src/lib/season-files.ts) plus the current season from GameStats. Club match reports (news
// articles with a parsed `report`) are linked to their games here, both archived and current;
// a report whose game is not in any schedule (seasons the old site has no page for) becomes a
// game of its own, so its result and scorers are not lost.
import { allNews, type NewsEntry } from "./news";
import { currentMatches, currentPlayers, currentStandings, CURRENT_SEASON_ID, CURRENT_SEASON_LABEL, LEAGUE_LABEL, type StandingRow } from "./current";
import { currentGoalies, currentScoring, rankRows, type GoalieRow, type ScoringRow } from "./stats";
import { TEAM, seasonLabel, seasonOfDate, slugify } from "./format";
import { groupOf, isOurs, mergeTables, reportFits, sameTable, squadOf, summarize, toStandings, type CompetitionSummary, type RosterGroup } from "./archive-rules";
import { orient, resultOf, type MatchView, type Score, type Side } from "./model";
import type { ArchiveCompetition, ArchiveMatch, ArchiveSeason, ArchiveStanding, ArchiveTraining, RawTable, SeasonIndexEntry, StaffMember } from "./schema";
import { playerHref, playerName } from "./players";
import { dict } from "../i18n";
import { competitionLabel as labelOf, competitionName } from "./competition";

import { extraIndexEntries, seasonFile } from "./season-files";
import { placementOf } from "./placements";

/* eslint-disable @typescript-eslint/no-explicit-any */
const files = import.meta.glob<{ default: unknown }>("../../data/seasons/index.json", { eager: true });

export interface CompetitionView {
  id: string;
  seasonId: string;
  team: string;
  league: string | null;
  label: string;
  matches: MatchView[];
  standings: StandingRow[];
  scoring: ScoringRow[];
  goalies: GoalieRow[];
  trainings: ArchiveTraining[];
  extraTables: RawTable[];
  /** Players of the season's roster and scoring (archive only; the current roster is GameStats). */
  roster?: RosterRow[];
  /** Coach, team manager… (club archive). */
  staff?: StaffMember[];
  /** Sources of data added beyond the old website (URLs or the club archive token). */
  sources?: string[];
  fromReports?: boolean;
  standingsNote?: string;
  /** Tables by stage (base season, play-off group) from data/manual/league-tables.json; the last is
   *  the final one and is also `standings`. */
  stages?: { title: string; stage: string | null; standings: StandingRow[]; source: string | null; note: string | null }[];
}

export interface RosterRow {
  name: string; href: string | null; number: string | null; group: RosterGroup; photo: string | null;
  gp: number | null; g: number | null; a: number | null; pts: number | null; gaa: number | null;
}

export interface SeasonView {
  id: string;
  label: string;
  status: SeasonIndexEntry["status"];
  note?: string;
  sourceUrl?: string;
  intro?: string;
  competitions: CompetitionView[];
  tournaments: TournamentView[];
}

export interface TournamentView {
  id: string;
  title: string;
  date: string | null;
  text?: string;
  matches: MatchView[];
  standings: StandingRow[];
  extraTables: RawTable[];
}

// ------------------------------------------------------------------ reports

const reportsBySource = new Map<string, NewsEntry>();
for (const n of allNews) if (n.data.sourceUrl) reportsBySource.set(n.data.sourceUrl, n);
const usedReports = new Set<string>();

const attachReport = (m: MatchView, entry: NewsEntry) => {
  const r = entry.data.report;
  usedReports.add(entry.id);
  m.reportSlug = entry.id;
  if (!r) return;
  const periods = r.periods?.map((p) => orient(p as Score, m.ours)) ?? null;
  m.report = { goals: r.goals, periods, penalties: r.penalties ? orient(r.penalties as Score, m.ours) : null, raw: r.raw };
  if (!m.periods && periods?.length) m.periods = periods;
  if (!m.penalties && r.penalties) m.penalties = orient(r.penalties as Score, m.ours);
};

// ------------------------------------------------------------------ archive conversion

const toMatch = (season: ArchiveSeason, c: ArchiveCompetition, a: ArchiveMatch & { reportSourceUrl?: string }, i: number): MatchView => {
  const ours: Side | null = isOurs(a.home) ? "home" : isOurs(a.away) ? "away" : null;
  const home = ours === "home" ? TEAM : a.home;
  const away = ours === "away" ? TEAM : a.away;
  const postponed = /odlo/i.test(a.scoreNote ?? "");
  return {
    key: `ar:${season.id}:${c.id}:${i}`,
    slug: null,
    seasonId: season.id,
    competitionId: c.id,
    competition: competitionName(c.league, c.team, season.id),
    team: c.team,
    date: a.date,
    time: a.time,
    planned: null,
    round: a.round,
    home, away, ours,
    opponent: ours === "home" ? a.away : ours === "away" ? a.home : `${a.home} – ${a.away}`,
    score: a.score,
    scoreNote: a.scoreNote,
    status: postponed ? "postponed" : a.score ? "played" : "unknown",
    result: resultOf(a.score, ours),
    liveNote: null,
    exhibition: null,
    venue: a.venue,
    periods: a.report?.periods ?? null, periodsEstimated: false, penalties: a.report?.penalties ?? null, notes: [], goals: null, lineups: null, scorers: [],
    gamestatsUrl: null, reportSlug: null,
    report: a.report ? { goals: a.report.goals, periods: a.report.periods, penalties: a.report.penalties, raw: [], source: a.report.source ?? null } : null,
    note: a.note ?? null,
    source: "archive",
    ...(a.reportSourceUrl ? { _reportSource: a.reportSourceUrl } : {}),
  } as MatchView;
};

// Archive rows get the GameStats photo of the same person (matched through the player identity,
// so name variants from old tables still find it); everyone else gets the silhouette.
const photoByHref = new Map(currentPlayers.filter((p) => p.photo).map((p) => [playerHref(p.name), p.photo] as const));
const photoOfName = (name: string) => { const h = playerHref(name); return h ? photoByHref.get(h) ?? null : null; };

const toScoring = (c: ArchiveCompetition): ScoringRow[] => {
  const rows = (c.scoring ?? []).filter((p) => p.gp !== 0 || (p.pts ?? 0) > 0).map((p) => ({
    rank: null, name: playerName(p.name), href: playerHref(p.name), number: p.number, position: p.position,
    gp: p.gp, g: p.g, a: p.a, pts: p.pts ?? ((p.g ?? 0) + (p.a ?? 0)), pim: p.pim, leagueRank: null, photo: photoOfName(p.name),
  }));
  return rankRows(rows);
};

const toGoalies = (c: ArchiveCompetition): GoalieRow[] => (c.goalies ?? []).map((g) => ({
  name: playerName(g.name), href: playerHref(g.name), number: null, gp: g.gp, w: null, d: null, l: null, ga: g.ga,
  gaa: g.gaa ?? (g.ga != null && g.gp ? g.ga / g.gp : null), so: g.so, svp: g.svp ?? null, photo: photoOfName(g.name),
}));

/** Everyone on the season's roster table or in its scoring / goalie stats, merged by name. */
const toRoster = (c: ArchiveCompetition): RosterRow[] => {
  const byName = new Map<string, RosterRow>();
  const get = (name: string) => {
    const key = name.trim().toLowerCase();
    if (!byName.has(key)) byName.set(key, { name: playerName(name), href: playerHref(name), number: null, group: "other", photo: photoOfName(name), gp: null, g: null, a: null, pts: null, gaa: null });
    return byName.get(key)!;
  };
  for (const r of c.roster ?? []) { const x = get(r.name); x.number ??= r.number; if (r.position) x.group = groupOf(r.position); }
  for (const s of c.scoring ?? []) {
    if (s.gp === 0 && !s.pts && !byName.has(s.name.trim().toLowerCase())) continue;
    const x = get(s.name);
    Object.assign(x, { gp: s.gp, g: s.g, a: s.a, pts: s.pts ?? ((s.g ?? 0) + (s.a ?? 0)) });
    x.number ??= s.number;
    if (x.group === "other" && s.position) x.group = groupOf(s.position);
  }
  for (const g of c.goalies ?? []) { const x = get(g.name); x.group = "goalies"; x.gp ??= g.gp; x.gaa = g.gaa ?? (g.ga != null && g.gp ? g.ga / g.gp : null); }
  return [...byName.values()];
};

// Final tables from LeagueRepublic for seasons where the old website has none.
interface LeagueTable { seasonId: string; competitionId: string; stage: string | null; title: string; source?: string; note?: string; rows: ArchiveStanding[] }
const leagueTablesFile = import.meta.glob<{ default: { tables: LeagueTable[] } }>("../../data/manual/league-tables.json", { eager: true });
const leagueTables: LeagueTable[] = Object.values(leagueTablesFile)[0]?.default.tables ?? [];
const stagesOf = (seasonId: string, c: ArchiveCompetition) => (c.standings?.length ? [] : leagueTables.filter((t) => t.seasonId === seasonId && t.competitionId === c.id))
  .map((t) => ({ title: t.title, stage: t.stage, standings: toStandings({ ...c, standings: t.rows }), source: t.source ?? null, note: t.note ?? null }));

const competitionLabel = (c: ArchiveCompetition, seasonId: string) => labelOf(c.league, c.team, seasonId);

// ------------------------------------------------------------------ seasons

const indexFile = files["../../data/seasons/index.json"]?.default as SeasonIndexEntry[] | undefined;
const fallbackIndex = (): SeasonIndexEntry[] => {
  const out: SeasonIndexEntry[] = [];
  for (let y = 2006; y <= Number(CURRENT_SEASON_ID.slice(0, 4)); y += 1) {
    const id = `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
    out.push({ id, label: seasonLabel(id), status: id === CURRENT_SEASON_ID ? "current" : id === "2020-21" ? "cancelled" : seasonFile(id) ? "archived" : "missing", note: id === "2020-21" ? "Sezóna se kvůli covidu-19 neodehrála." : undefined });
  }
  return out;
};
const index = [...extraIndexEntries, ...(indexFile ?? fallbackIndex())]
  .sort((a, b) => a.id.localeCompare(b.id))
  .map((s) => ({ ...s, label: seasonLabel(s.id) }));

const archiveCompetitions: CompetitionView[] = [];
const seasonViews: SeasonView[] = index.map((entry) => {
  if (entry.id === CURRENT_SEASON_ID || entry.status === "current") {
    return {
      ...entry, label: CURRENT_SEASON_LABEL, status: "current", tournaments: [],
      competitions: [{
        id: "bnb-cup", seasonId: CURRENT_SEASON_ID, team: TEAM, league: LEAGUE_LABEL, label: LEAGUE_LABEL,
        matches: currentMatches, standings: currentStandings, scoring: currentScoring, goalies: currentGoalies, trainings: [], extraTables: [],
      }],
    };
  }
  const file = seasonFile(entry.id);
  const competitions = (file?.competitions ?? []).map((c) => {
    const stages = stagesOf(entry.id, c);
    const view: CompetitionView = {
      id: c.id, seasonId: entry.id, team: c.team, league: c.league, label: competitionLabel(c, entry.id),
      matches: c.matches.map((m, i) => toMatch(file!, c, m, i)),
      standings: stages.length ? stages.at(-1)!.standings : toStandings(c), scoring: toScoring(c), goalies: toGoalies(c), roster: toRoster(c),
      trainings: c.trainings ?? [], extraTables: c.extraTables ?? [], standingsNote: c.standingsNote,
      stages: stages.length ? stages : undefined,
      staff: c.staff?.length ? c.staff : undefined, sources: c.sources?.length ? c.sources : undefined,
    };
    archiveCompetitions.push(view);
    return view;
  });
  const tournaments: TournamentView[] = (file?.tournaments ?? []).map((t, ti) => {
    const pseudo = { id: `turnaj-${ti + 1}`, team: TEAM, league: t.title, standings: t.standings ?? [] } as unknown as ArchiveCompetition;
    return {
      id: pseudo.id, title: t.title, date: t.date, text: t.text,
      matches: t.matches.map((m, i) => ({ ...toMatch(file!, pseudo, { ...m, date: m.date ?? t.date }, i), competition: t.title })),
      standings: toStandings(pseudo), extraTables: t.extraTables ?? [],
    };
  });
  return { ...entry, sourceUrl: entry.sourceUrl ?? file?.sourceUrl, intro: file?.intro, competitions, tournaments };
});

// Exhibition games of past seasons (data/manual/archive-exhibitions.json), e.g. Winter Classic 2026.
interface ArchiveExhibition { seasonId: string; label: string; edition?: number; venue: string; place: string; map?: string; date: string; time: string | null; home: string; away: string; score: Score | null; article?: string }
const exhibitionsFile = import.meta.glob<{ default: { games: ArchiveExhibition[] } }>("../../data/manual/archive-exhibitions.json", { eager: true });
for (const x of Object.values(exhibitionsFile)[0]?.default.games ?? []) {
  const season = seasonViews.find((s) => s.id === x.seasonId);
  if (!season || season.status === "current") continue;
  let comp = season.competitions.find((c) => c.id === "exhibice");
  if (!comp) {
    comp = { id: "exhibice", seasonId: season.id, team: TEAM, league: "Exhibice", label: "Exhibiční utkání", matches: [], standings: [], scoring: [], goalies: [], trainings: [], extraTables: [] };
    season.competitions.push(comp);
    archiveCompetitions.push(comp);
  }
  const ours: Side | null = isOurs(x.home) ? "home" : isOurs(x.away) ? "away" : null;
  const m: MatchView = {
    key: `ex:${season.id}:${comp.matches.length}`, slug: null, seasonId: season.id, competitionId: comp.id, competition: x.edition ? `${x.label} ${x.date.slice(0, 4)}` : x.label,
    team: TEAM, date: x.date, time: x.time, planned: null, round: null, home: x.home, away: x.away, ours,
    opponent: ours === "home" ? x.away : x.home, score: x.score, scoreNote: null, status: x.score ? "played" : "unknown", result: resultOf(x.score, ours), liveNote: null,
    exhibition: { label: x.label, edition: x.edition, venue: x.venue, place: x.place, map: x.map, article: x.article },
    venue: x.venue, periods: null, periodsEstimated: false, penalties: null, notes: [], goals: null, lineups: null, scorers: [],
    gamestatsUrl: null, reportSlug: null, report: null, source: "archive",
  };
  const article = x.article ? allNews.find((n) => n.id === x.article) : undefined;
  if (article) attachReport(m, article);
  comp.matches.push(m);
}

// Link reports: first the explicit link from the old schedule, then by score/opponent/date.
const allArchiveMatches = archiveCompetitions.flatMap((c) => c.matches);
for (const m of allArchiveMatches as (MatchView & { _reportSource?: string })[]) {
  const entry = m._reportSource ? reportsBySource.get(m._reportSource) : undefined;
  if (entry) attachReport(m, entry);
}
const candidates = [...allArchiveMatches, ...currentMatches];
for (const entry of allNews) {
  if (usedReports.has(entry.id)) continue;
  if (entry.data.match) {
    const m = candidates.find((x) => x.slug === entry.data.match);
    if (m) { attachReport(m, entry); continue; }
  }
  if (!entry.data.report) continue;
  const m = candidates.find((x) => !x.reportSlug && reportFits(entry, x));
  if (m) attachReport(m, entry);
}

// Reports without a game in any schedule become games of their own ("Zápasy z reportů").
for (const entry of allNews) {
  const r = entry.data.report;
  if (!r || usedReports.has(entry.id)) continue;
  const date = r.matchDate ?? null;
  const seasonId = seasonOfDate(date ?? entry.data.date);
  const season = seasonViews.find((s) => s.id === seasonId);
  if (!season || season.status === "current") continue;
  let comp = season.competitions.find((c) => c.fromReports);
  if (!comp) {
    comp = { id: "reporty", seasonId, team: TEAM, league: "Zápasy z reportů", label: "Zápasy z reportů na starém webu", matches: [], standings: [], scoring: [], goalies: [], trainings: [], extraTables: [], fromReports: true };
    season.competitions.push(comp);
    archiveCompetitions.push(comp);
  }
  const m: MatchView = {
    key: `rep:${entry.id}`, slug: null, seasonId, competitionId: "reporty", competition: entry.data.category === "bnb-cup" ? competitionName("BNB Cup", "HC Lány", seasonId) : "Zápas z reportu",
    team: TEAM, date, time: null, planned: null, round: null, home: TEAM, away: r.opponent, ours: "home", opponent: r.opponent,
    score: r.score as Score, scoreNote: null, status: "played", result: resultOf(r.score as Score, "home"), liveNote: null, exhibition: null,
    venue: null, periods: null, periodsEstimated: false, penalties: null, notes: [], goals: null, lineups: null, scorers: [],
    gamestatsUrl: null, reportSlug: null, report: null, note: date ? null : `datum zápasu neznáme, článek vyšel ${entry.data.date}`, source: "archive",
  };
  // The club writes report titles Lány-first; the real home side is unknown, so HC Lány stays first.
  attachReport(m, entry);
  comp.matches.push(m);
  if (season.status === "missing") season.status = "archived";
}
for (const c of archiveCompetitions.filter((x) => x.fromReports)) c.matches.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));

// Detail pages for archived games with more than a score (a report).
const taken = new Set(currentMatches.map((m) => m.slug).filter(Boolean));
for (const m of archiveCompetitions.flatMap((c) => c.matches)) {
  if (!m.reportSlug && !m.report) continue;
  const base = m.date ? `${m.date}-${slugify(m.opponent)}` : `${m.seasonId}-${slugify(m.opponent)}-${slugify(m.reportSlug ?? m.round ?? m.key)}`.slice(0, 80);
  let slug = base;
  for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
  taken.add(slug);
  m.slug = slug;
}

export const seasons: SeasonView[] = seasonViews;
const tablesOf = (c: CompetitionView) => (c.stages?.length ? c.stages.map((s) => s.standings) : [c.standings]);
export interface TableGroup { c: CompetitionView; members: CompetitionView[] }
/** Competitions of a season with a table; when A and B played one league, its table shows once
 *  (on the first of them) with both our rows marked. */
export const sharedTables = (comps: CompetitionView[]): TableGroup[] => {
  const groups: CompetitionView[][] = [];
  for (const c of comps.filter((x) => x.standings.length)) {
    const group = groups.find(([first]) => {
      const a = tablesOf(first!);
      const b = tablesOf(c);
      return a.length === b.length && a.every((t, i) => sameTable(t, b[i]!));
    });
    if (group) group.push(c);
    else groups.push([c]);
  }
  return groups.map((members) => {
    const first = members[0]!;
    if (members.length === 1) return { c: first, members };
    const merged = (i: number) => mergeTables(members.map((m) => tablesOf(m)[i]!));
    const stages = first.stages?.length ? first.stages.map((s, i) => ({ ...s, standings: merged(i) })) : undefined;
    return { c: { ...first, stages, standings: stages ? stages.at(-1)!.standings : merged(0) }, members };
  });
};

export const playedSeasons = seasons.filter((s) => s.status === "archived" || s.status === "current");
export const seasonById = (id: string) => seasons.find((s) => s.id === id);
export const archiveMatches: MatchView[] = archiveCompetitions.flatMap((c) => c.matches);
export { archiveCompetitions };

/** News article id -> the game it reports on. */
export const matchOfReport = (newsId: string): MatchView | undefined =>
  [...archiveMatches, ...currentMatches].find((m) => m.reportSlug === newsId);

// ------------------------------------------------------------------ season summaries

export type { CompetitionSummary };

/** Our place and record in one competition: from the table when there is one, else from the games. */
export const summaryOf = (c: CompetitionView, final = c.seasonId !== CURRENT_SEASON_ID): CompetitionSummary => summarize(c, final);

/** summaryOf, completed by data/manual/placements.json where the archive table is missing or wrong. */
const withPlacement = (x: CompetitionSummary, seasonId: string): CompetitionSummary => {
  const p = placementOf(seasonId, x.competitionId);
  const last = p?.stages.at(-1);
  if (!p || !last) return x;
  return {
    ...x,
    label: p.competition ? (x.team === TEAM ? p.competition : `${x.team} · ${p.competition}`) : x.label,
    place: last.place, teams: last.teams,
    w: last.w ?? x.w, d: last.d ?? x.d, l: last.l ?? x.l, games: last.gp ?? x.games,
    gf: last.gf ?? x.gf, ga: last.ga ?? x.ga, pts: last.pts ?? x.pts,
    hasTable: true, approx: !!last.approx, stage: last.stage, move: last.move ?? null,
    earlier: p.stages.slice(0, -1).map((q) => ({ stage: q.stage, place: q.place, teams: q.teams })),
    note: last.note ?? null, sources: [...new Set([...(last.source ? [last.source] : []), ...(last.sources ?? [])])],
  };
};

/** Competitions with a schedule or table (exhibitions and report-only games are not a season). */
export const seasonSummaries = (s: SeasonView): CompetitionSummary[] =>
  s.competitions.filter((c) => c.id !== "exhibice" && !c.fromReports && (c.standings.length || c.matches.length)).map((c) => withPlacement(summaryOf(c, s.status !== "current"), s.id));

/** The competition of a summary without the team ("HC Lány A · AMHL Slaný" → "AMHL Slaný"); null when
 *  only the team is known. */
export const competitionOf = (x: CompetitionSummary): string | null =>
  x.label.startsWith(`${x.team} · `) ? x.label.slice(x.team.length + 3) : x.label === x.team ? null : x.label;

/** The place of one squad, for season pickers and the chart: the first competition with a table,
 *  a finished one before an abandoned one (2021/22: BNB Cup 2. liga, not the unfinished AMHL). */
export const squadPlace = (s: SeasonView, squad: "A" | "B"): CompetitionSummary | null => {
  const all = seasonSummaries(s).filter((x) => x.place && squadOf(x.team) === squad);
  return all.find((x) => !/nedohran/i.test(x.stage ?? "")) ?? all[0] ?? null;
};

/** The A team's place, for season pickers and the chart. */
export const mainPlace = (s: SeasonView): CompetitionSummary | null => squadPlace(s, "A");

/** Season picker entry: "2025/26 · 3. místo" (A team), "2009/10 · A 3. místo · B 5. místo" when the
 *  B team played alongside, plain label without a table. */
export const seasonOptionLabel = (s: SeasonView): string => {
  const a = mainPlace(s)?.place, b = squadPlace(s, "B")?.place;
  const h = dict().header;
  if (a && b) return `${s.label} · ${h.squadPlace("A", a)} · ${h.squadPlace("B", b)}`;
  const only = a ?? b;
  return only ? `${s.label} · ${b && !a ? h.squadPlace("B", b) : h.place(only)}` : s.label;
};
