// Archived season files: data/seasons/<id>.json (rewritten by the migration) with the club archive
// (data/manual/club-archive.json, kept by the chairman) applied on top, so hand-entered data
// survives a re-migration. Seasons the old website never had come whole from the club archive.
// Read by src/lib/archive.ts and src/lib/people.ts.
import type { ArchiveCompetition, ArchiveMatch, ArchiveSeason, SeasonIndexEntry } from "./schema";

/** Source token of data from the club archive; rendered as text, never as a link. */
export const CLUB_ARCHIVE = "archiv-klubu";

export interface MatchPatch { find: Partial<ArchiveMatch>; set: Partial<ArchiveMatch> }
export interface CompetitionPatch {
  seasonId: string;
  competitionId: string;
  matches?: MatchPatch[];
  goalies?: ArchiveCompetition["goalies"];
  roster?: ArchiveCompetition["roster"];
  staff?: ArchiveCompetition["staff"];
  dropStandings?: boolean;
}
interface ClubArchive { seasons?: ArchiveSeason[]; patches?: CompetitionPatch[]; players?: Record<string, { born?: number }> }

const files = import.meta.glob<{ default: unknown }>("../../data/seasons/*.json", { eager: true });
const clubFile = import.meta.glob<{ default: ClubArchive }>("../../data/manual/club-archive.json", { eager: true });
const club: ClubArchive = Object.values(clubFile)[0]?.default ?? {};

const fits = (m: ArchiveMatch, find: Partial<ArchiveMatch>) =>
  Object.entries(find).every(([k, v]) => (m as unknown as Record<string, unknown>)[k] === v);

const withSource = (c: ArchiveCompetition): ArchiveCompetition => ({ ...c, sources: [...new Set([...(c.sources ?? []), CLUB_ARCHIVE])] });

/** A season with the club archive's corrections of its competitions applied. */
export const applyPatches = (season: ArchiveSeason, patches: CompetitionPatch[]): ArchiveSeason => {
  const mine = patches.filter((p) => p.seasonId === season.id);
  if (!mine.length) return season;
  return {
    ...season,
    competitions: season.competitions.map((c) => {
      const p = mine.find((x) => x.competitionId === c.id);
      if (!p) return c;
      const matches = c.matches.map((m) => {
        const fix = p.matches?.find((x) => fits(m, x.find));
        return fix ? { ...m, ...fix.set } : m;
      });
      return withSource({
        ...c,
        matches,
        standings: p.dropStandings ? null : c.standings,
        goalies: p.goalies ?? c.goalies,
        roster: p.roster ?? c.roster,
        staff: [...(c.staff ?? []), ...(p.staff ?? [])],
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
