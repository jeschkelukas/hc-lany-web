// Czech formatting rules from the design system: "pá 18. 12. 2026", "20:15", decimal comma
// ("Ø 3,80"), names "First Last", results from the home – away perspective.

export const TEAM = "HC Lány";

const WEEKDAYS = ["ne", "po", "út", "st", "čt", "pá", "so"];
const MONTHS = ["leden", "únor", "březen", "duben", "květen", "červen", "červenec", "srpen", "září", "říjen", "listopad", "prosinec"];
const MONTHS_GEN = ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"];

export const slugify = (s: string): string =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const parts = (date: string) => date.slice(0, 10).split("-").map(Number) as [number, number, number];

/** "pá 18. 12. 2026" */
export const formatDate = (date: string, { weekday = true, year = true } = {}): string => {
  const [y, m, d] = parts(date);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday ? `${wd} ` : ""}${d}. ${m}.${year ? ` ${y}` : ""}`;
};

/** "18. prosince 2026" */
export const formatDateLong = (date: string): string => {
  const [y, m, d] = parts(date);
  return `${d}. ${MONTHS_GEN[m - 1]} ${y}`;
};

/** "prosinec 2026" */
export const monthLabel = (date: string): string => {
  const [y, m] = parts(date);
  return `${MONTHS[m - 1]} ${y}`;
};

export const decimal = (x: number, digits = 2): string => x.toFixed(digits).replace(".", ",");

/** GameStats "Jeschke Lukáš" -> "Lukáš Jeschke". Multi-word surnames are not used in the league. */
export const flipName = (gsName: string): string => {
  const [surname, ...first] = gsName.trim().split(/\s+/);
  return [...first, surname].join(" ");
};

export const splitName = (name: string): { first: string; last: string } => {
  const words = name.trim().split(/\s+/);
  if (words.length < 2) return { first: "", last: name };
  return { first: words.slice(0, -1).join(" "), last: words.at(-1)! };
};

/** Czech plural: plural(3, "gól", "góly", "gólů"). */
export const plural = (n: number, one: string, few: string, many: string): string =>
  `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;

export const pragueToday = (now = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/** "dnes", "zítra", "za 3 dny", "za 13 dní" (relative to `today`). */
export const countdown = (date: string, today: string): string => {
  const days = Math.round((Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days < 0) return "";
  if (days === 0) return "dnes";
  if (days === 1) return "zítra";
  if (days < 5) return `za ${days} dny`;
  return `za ${days} dní`;
};

/** Initials for a team without a logo: "Kralovice 1944" -> "K", "Old Stars" -> "OS". */
export const initials = (name: string): string =>
  name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

export const seasonLabel = (id: string): string => id.replace("-", "/");

/** Season id of a date: seasons run from August to July. */
export const seasonOfDate = (date: string): string => {
  const [y, m] = parts(date);
  const start = m >= 8 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
};

export const sumBy = <T>(items: T[], pick: (item: T) => number | null | undefined): number =>
  items.reduce((total, item) => total + (pick(item) ?? 0), 0);
