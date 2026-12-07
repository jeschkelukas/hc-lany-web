// Archived season files: data/seasons/<id>.json (rewritten by the migration) with the club archive
// (data/manual/club-archive.json, kept by the chairman) applied on top, so hand-entered data
// survives a re-migration. Seasons the old website never had come whole from the club archive.
// Read by src/lib/archive.ts and src/lib/people.ts.
import type { ArchiveCompetition, ArchiveMatch, ArchiveScoringLine, ArchiveSeason, RawTable, SeasonIndexEntry } from "./schema";

/** Source token of data from the club archive; rendered as text, never as a link. */
export const CLUB_ARCHIVE = "archiv-klubu";

export interface MatchPatch { find: Partial<ArchiveMatch>; set: Partial<ArchiveMatch> }
/** A game the old website does not have; inserted before the first game that fits `before`, else appended. */
export type AddedMatch = ArchiveMatch & { before?: Partial<ArchiveMatch> };
export interface CompetitionPatch {
  seasonId: string;
  competitionId: string;
  matches?: MatchPatch[];
  addMatches?: AddedMatch[];
  /** Scoring lines merged by name: fields of an existing line are overwritten, new names are appended. */
  scoring?: (Partial<ArchiveScoringLine> & { name: string })[];
  goalies?: ArchiveCompetition["goalies"];
  roster?: ArchiveCompetition["roster"];
  staff?: ArchiveCompetition["staff"];
  extraTables?: RawTable[];
  standingsNote?: string;
  dropStandings?: boolean;
}
interface ClubArchive { seasons?: ArchiveSeason[]; patches?: CompetitionPatch[]; players?: Record<string, { born?: number }> }

const files = import.meta.glob<{ default: unknown }>("../../data/seasons/*.json", { eager: true });
const clubFile = import.meta.glob<{ default: ClubArchive }>("../../data/manual/club-archive.json", { eager: true });
const club: ClubArchive = Object.values(clubFile)[0]?.default ?? {};

const fits = (m: ArchiveMatch, find: Partial<ArchiveMatch>) =>
  Object.entries(find).every(([k, v]) => (m as unknown as Record<string, unknown>)[k] === v);

const withSource = (c: ArchiveCompetition): ArchiveCompetition => ({ ...c, sources: [...new Set([...(c.sources ?? []), CLUB_ARCHIVE])] });

const withAdded = (matches: ArchiveMatch[], added: AddedMatch[] = []): ArchiveMatch[] => {
  const out = [...matches];
  for (const { before, ...m } of added) {
    const i = before ? out.findIndex((x) => fits(x, before)) : -1;
    if (i >= 0) out.splice(i, 0, m);
    else out.push(m);
  }
  return out;
};

const mergeScoring = (lines: ArchiveCompetition["scoring"], fixes: CompetitionPatch["scoring"]): ArchiveCompetition["scoring"] => {
  if (!fixes?.length) return lines;
  const out = (lines ?? []).map((l) => ({ ...l, ...fixes.find((f) => f.name === l.name) }));
  const added = fixes.filter((f) => !out.some((l) => l.name === f.name))
    .map((f) => ({ rank: null, nameRaw: f.name, number: null, position: null, gp: null, g: null, a: null, pts: null, pim: null, ...f }));
  return [...out, ...added];
};

/** A season with the club archive's corrections of its competitions applied. */
export const applyPatches = (season: ArchiveSeason, patches: CompetitionPatch[]): ArchiveSeason => {
  const mine = patches.filter((p) => p.seasonId === season.id);
  if (!mine.length) return season;
  return {
    ...season,
    competitions: season.competitions.map((c) => {
      const p = mine.find((x) => x.competitionId === c.id);
      if (!p) return c;
      const matches = withAdded(c.matches.map((m) => {
        const fix = p.matches?.find((x) => fits(m, x.find));
        return fix ? { ...m, ...fix.set } : m;
      }), p.addMatches);
      return withSource({
        ...c,
        matches,
        standings: p.dropStandings ? null : c.standings,
        standingsNote: p.standingsNote ?? c.standingsNote,
        scoring: mergeScoring(c.scoring, p.scoring),
        goalies: p.goalies ?? c.goalies,
        roster: p.roster ?? c.roster,
        staff: [...(c.staff ?? []), ...(p.staff ?? [])],
        extraTables: [...(c.extraTables ?? []), ...(p.extraTables ?? [])],
      });
    }),
  };
};

const patched = (season: ArchiveSeason) => applyPatches(season, club.patches ?? []);

const migrated = Object.entries(files)
  .filter(([path]) => /\/\d{4}-\d{2}\.json$/.test(path))
  .map(([, m]) => m.default as ArchiveSeason);
const extra = (club.seasons ?? []).filter((s) => !migrated.some((m) => m.id === s.id));

/** Every archived season, oldest first. */
export const seasonFiles: ArchiveSeason[] = [...migrated.map(patched), ...extra].sort((a, b) => a.id.localeCompare(b.id));
export const seasonFile = (id: string) => seasonFiles.find((s) => s.id === id);

/** Index entries for seasons that only the club archive has (the migration's index.json lacks them). */
export const extraIndexEntries: SeasonIndexEntry[] = extra.map((s) => ({ id: s.id, label: s.label, status: "archived" }));

/** Birth year from the club's rosters (only the year is kept), by archive name. */
export const clubBornOf = (name: string): number | null => club.players?.[name]?.born ?? null;
