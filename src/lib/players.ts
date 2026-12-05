// Player registry (profiles at /hrac/<slug>/). Filled from the current GameStats roster and, once
// merged, the archive (see src/lib/people.ts). Lookups go by "First Last".
import { currentPlayers } from "./current";
import { slugify } from "./format";
import { people } from "./people";

const byName = new Map<string, string>();
for (const p of people) for (const alias of p.aliases) byName.set(alias.toLowerCase(), p.slug);
for (const p of currentPlayers) if (!byName.has(p.name.toLowerCase())) byName.set(p.name.toLowerCase(), slugify(p.name));

/** Profile URL of a player by "First Last" (or a known alias), or null when there is no profile. */
export const playerHref = (name: string | null | undefined): string | null => {
  if (!name) return null;
  const slug = byName.get(name.trim().toLowerCase());
  return slug ? `/hrac/${slug}/` : null;
};
