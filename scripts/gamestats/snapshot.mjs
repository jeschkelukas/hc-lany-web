import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

// The last good GameStats data is kept in data/gamestats/snapshot.json, versioned in git (the
// "Update data" workflow commits it; git history is the backup of every state) and published with
// every deploy at /data/snapshot.json, so a fresh download that came back thinner
// than what we already had cannot wipe the site. Within one season points, played matches and
// recorded scorers only ever grow; a new season (different league label) starts from scratch.
export const SNAPSHOT_PATH = "data/gamestats/snapshot.json";

export const loadSnapshot = (path = SNAPSHOT_PATH) => {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.warn(`Snapshot unreadable (${error.message}), ignoring it`);
    return null;
  }
};

export const pragueDate = (date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

export const saveSnapshot = (snapshot) => {
  mkdirSync("data/gamestats", { recursive: true });
  writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`);
};

const sum = (items, pick) => items.reduce((total, item) => total + pick(item), 0);

// Keeps the archived value when the fresh one measures lower within the same season.
const keepRicher = (label, fresh, archived, measure, sameSeason) => {
  if (!archived || !sameSeason) return fresh;
  const now = measure(fresh);
  const before = measure(archived);
  if (now >= before) return fresh;
  console.warn(`${label}: fresh data looks incomplete (${now} < ${before}), keeping the archived version`);
  return archived;
};

export const guardScoring = (fresh, archived, sameSeason) =>
  keepRicher("scoring", fresh, archived, (s) => sum(s.players, (p) => p.pts), sameSeason);

export const guardStandings = (fresh, archived, sameSeason) =>
  keepRicher("standings", fresh, archived, (s) => sum(s.teams, (t) => t.gp), sameSeason);

export const guardSchedule = (fresh, archived, sameSeason) =>
  keepRicher("schedule", fresh, archived, (s) => s.matches.filter((m) => m.score && !m.live).length, sameSeason);

// Per match, keep whichever list records more HC Lány goals and assists (fresh wins a tie).
export const mergeMatchScorers = (fresh, archived, sameSeason) => {
  const merged = new Map(fresh);
  if (!archived || !sameSeason) return merged;
  for (const [kickoff, oldList] of Object.entries(archived)) {
    const newList = merged.get(kickoff);
    const points = (list) => sum(list ?? [], (s) => s.g + s.a);
    if (!newList || points(oldList) > points(newList)) {
      if (newList) console.warn(`match ${kickoff}: fresh scorers look incomplete, keeping the archived list`);
      merged.set(kickoff, oldList);
    }
  }
  return merged;
};
