// Seasons from 2006/07 to today in one shape: archived seasons migrated from the old website
// (data/seasons/<id>.json) plus the current season from GameStats. Club match reports (news
// articles with a parsed `report`) are linked to their games here, both archived and current;
// a report whose game is not in any schedule (seasons the old site has no page for) becomes a
// game of its own, so its result and scorers are not lost.
import { allNews, type NewsEntry } from "./news";
import { currentMatches, currentStandings, CURRENT_SEASON_ID, CURRENT_SEASON_LABEL, LEAGUE_LABEL, type StandingRow } from "./current";
import { currentGoalies, currentScoring, rankRows, type GoalieRow, type ScoringRow } from "./stats";
import { TEAM, seasonLabel, seasonOfDate, slugify } from "./format";
import { orient, resultOf, type MatchView, type Score, type Side } from "./model";
import type { ArchiveCompetition, ArchiveMatch, ArchiveSeason, ArchiveTraining, RawTable, SeasonIndexEntry } from "./schema";
import { playerHref } from "./players";
import { competitionLabel as labelOf, competitionName } from "./competition";

/* eslint-disable @typescript-eslint/no-explicit-any */
const files = import.meta.glob<{ default: unknown }>("../../data/seasons/*.json", { eager: true });
const seasonFile = (id: string) => files[`../../data/seasons/${id}.json`]?.default as ArchiveSeason | undefined;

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
  fromReports?: boolean;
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

const isOurs = (team: string) => team === TEAM || /^HC Lány\b/i.test(team) || /^Lány\b/i.test(team);

// ------------------------------------------------------------------ reports

const reportsBySource = new Map<string, NewsEntry>();
for (const n of allNews) if (n.data.sourceUrl) reportsBySource.set(n.data.sourceUrl, n);
const usedReports = new Set<string>();

const stems = (name: string) => slugify(name).split("-").filter((w) => w.length >= 4 && !/^\d+$/.test(w)).map((w) => w.slice(0, 5));
const DAY = 86_400_000;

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

// Pairs a report with a game by score (Lány-first), opponent name and date (the stated match date,
// or a publish date up to 30 days after the game) — the rule of the old widgets.
const reportFits = (entry: NewsEntry, m: MatchView): boolean => {
  const r = entry.data.report;
  if (!r || !m.score || !m.ours || !m.date) return false;
  const ours = m.ours === "home" ? m.score : [m.score[1], m.score[0]];
  if (ours[0] !== r.score[0] || ours[1] !== r.score[1]) return false;
  const want = stems(m.opponent);
  if (!stems(r.opponent).some((s) => want.includes(s))) return false;
  if (r.matchDate) return r.matchDate === m.date;
  const game = Date.parse(m.date);
  const published = Date.parse(entry.data.date);
  return published >= game - DAY && published <= game + 30 * DAY;
};

// ------------------------------------------------------------------ archive conversion

const toMatch = (season: ArchiveSeason, c: ArchiveCompetition, a: ArchiveMatch & { note?: string; reportSourceUrl?: string }, i: number): MatchView => {
  const ours: Side | null = isOurs(a.home) ? "home" : isOurs(a.away) ? "away" : null;
  const home = ours === "home" ? TEAM : a.home;
  const away = ours === "away" ? TEAM : a.away;
  const postponed = /odlo/i.test(a.scoreNote ?? "");
  return {
    key: `ar:${season.id}:${c.id}:${i}`,
    slug: null,
    seasonId: season.id,
    competitionId: c.id,
    competition: competitionName(c.league, c.team),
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
    periods: null, periodsEstimated: false, penalties: null, notes: [], goals: null, lineups: null, scorers: [],
    gamestatsUrl: null, reportSlug: null, report: null,
    note: a.note ?? null,
    source: "archive",
    ...(a.reportSourceUrl ? { _reportSource: a.reportSourceUrl } : {}),
  } as MatchView;
};

const toStandings = (c: ArchiveCompetition): StandingRow[] => (c.standings ?? []).map((s, i) => ({
  rank: s.rank ?? i + 1, team: isOurs(s.team) ? TEAM : s.team, gp: s.gp, w: s.w, otw: s.otw ?? null, d: s.d, otl: s.otl ?? null, l: s.l,
  gf: s.gf, ga: s.ga, pts: s.pts,
  scoreText: s.gf != null && s.ga != null ? `${s.gf}:${s.ga}` : "–",
  form: [], logo: null, ours: isOurs(s.team),
}));

const toScoring = (c: ArchiveCompetition): ScoringRow[] => {
  const rows = (c.scoring ?? []).filter((p) => p.gp !== 0 || (p.pts ?? 0) > 0).map((p) => ({
    rank: null, name: p.name, href: playerHref(p.name), number: p.number, position: p.position,
    gp: p.gp, g: p.g, a: p.a, pts: p.pts ?? ((p.g ?? 0) + (p.a ?? 0)), pim: p.pim, leagueRank: null, photo: null,
  }));
  return rankRows(rows);
};

const toGoalies = (c: ArchiveCompetition): GoalieRow[] => (c.goalies ?? []).map((g) => ({
  name: g.name, href: playerHref(g.name), number: null, gp: g.gp, w: null, d: null, l: null, ga: g.ga,
  gaa: g.gaa ?? (g.ga != null && g.gp ? g.ga / g.gp : null), so: g.so, photo: null,
}));

const competitionLabel = (c: ArchiveCompetition) => labelOf(c.league, c.team);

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
const index = (indexFile ?? fallbackIndex()).map((s) => ({ ...s, label: seasonLabel(s.id) }));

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
    const view: CompetitionView = {
      id: c.id, seasonId: entry.id, team: c.team, league: c.league, label: competitionLabel(c),
      matches: c.matches.map((m, i) => toMatch(file!, c, m, i)),
      standings: toStandings(c), scoring: toScoring(c), goalies: toGoalies(c),
      trainings: c.trainings ?? [], extraTables: c.extraTables ?? [],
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
    key: `rep:${entry.id}`, slug: null, seasonId, competitionId: "reporty", competition: entry.data.category === "bnb-cup" ? competitionName("BNB Cup") : "Zápas z reportu",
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
  if (!m.reportSlug) continue;
  const base = m.date ? `${m.date}-${slugify(m.opponent)}` : `${m.seasonId}-${slugify(m.opponent)}-${slugify(m.reportSlug)}`.slice(0, 80);
  let slug = base;
  for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
  taken.add(slug);
  m.slug = slug;
}

export const seasons: SeasonView[] = seasonViews;
export const playedSeasons = seasons.filter((s) => s.status === "archived" || s.status === "current");
export const seasonById = (id: string) => seasons.find((s) => s.id === id);
export const archiveMatches: MatchView[] = archiveCompetitions.flatMap((c) => c.matches);
export { archiveCompetitions };

/** News article id -> the game it reports on. */
export const matchOfReport = (newsId: string): MatchView | undefined =>
  [...archiveMatches, ...currentMatches].find((m) => m.reportSlug === newsId);
