// Display names of competitions – the one place that turns GameStats league names and the old
// website's competition names into what the site shows. Never append the season: pages show it
// separately ("BNB Cup 2. liga", not "2. liga 2026/27").

// The old website calls every BNB Cup season just "BNB Cup Rakovník"; the level is known from the
// club: 2. liga 2021/22 (won it, promoted), 1. liga 2022/23–2024/25 (relegated), 2. liga since 2025/26.
const BNB_LEVEL: Record<string, string> = {
  "2021-22": "BNB Cup 2. liga", "2022-23": "BNB Cup 1. liga", "2023-24": "BNB Cup 1. liga", "2024-25": "BNB Cup 1. liga",
  "2025-26": "BNB Cup 2. liga", "2026-27": "BNB Cup 2. liga",
};

const RULES: [RegExp, string][] = [
  [/2\.\s*liga/i, "BNB Cup 2. liga"],
  [/1\.\s*liga/i, "BNB Cup 1. liga"],
  [/amhl/i, "AMHL Slaný"],
  [/^(mop|meziokresní přebor)\b.*dor/i, "Meziokresní přebor dorostu"],
  [/^(mop|meziokresní přebor)\b.*žák/i, "Meziokresní přebor žáků"],
];

/**
 * @param raw  league name from GameStats ("2. liga 2026/27") or the old website ("BNB Cup Rakovník",
 *             "MOP mužů"); null when the old page did not name it
 * @param team our team in that competition ("HC Lány", "HC Lány B", "HC Lány dorost")
 * @param seasonId "2022-23": gives the BNB Cup level when the name does not say it
 */
export const competitionName = (raw: string | null | undefined, team = "HC Lány", seasonId?: string): string => {
  const name = (raw ?? "").replace(/\s*\d{4}\s*[/–-]\s*\d{2,4}\s*$/, "").trim();
  for (const [re, label] of RULES) if (re.test(name)) return label;
  if (/bnb/i.test(name)) return (seasonId && BNB_LEVEL[seasonId]) || "BNB Cup";
  if (/^(mop|meziokresní přebor)\b/i.test(name)) {
    return /dorost/i.test(team) ? "Meziokresní přebor dorostu" : /žác/i.test(team) ? "Meziokresní přebor žáků" : "Meziokresní přebor mužů";
  }
  // Old seasons without a named competition show the team instead.
  return name || team;
};

/** "HC Lány B · AMHL Slaný" for other teams of the club, just the competition for the A team. */
export const competitionLabel = (raw: string | null | undefined, team: string, seasonId?: string): string => {
  if (!raw) return team;
  const name = competitionName(raw, team, seasonId);
  return team === "HC Lány" ? name : `${team} · ${name}`;
};
