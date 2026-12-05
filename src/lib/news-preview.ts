// What a news card shows when the article has no cover photo of its own. Never an empty placeholder:
//   match     – report from a game: mini scoreboard (teams, big score, V/R/P) on the band
//   schedule  – training schedule / organisational note: big date and time, venue, more dates
//   photo     – a club photo that fits the topic (the article's own album, Winter Classic, …)
//   text      – nothing fits: a compact text card without a media part
// Plus a readable perex: "2.9.2026 od 20:15 hod. - ZS Rakovník" → "2. 9. 2026, 20:15, Zimní stadion Rakovník".
import type { ImageMetadata } from "astro";
import type { NewsEntry } from "./news";
import { excerptOf } from "./news";
import { matchOfReport } from "./archive";
import { allMatches } from "./matches";
import { assetOrNull, assetsIn } from "./images";
import { resultOf, type Result } from "./model";

export type NewsPreview =
  | { kind: "photo"; image: ImageMetadata; alt: string }
  | { kind: "match"; home: string; away: string; score: [number, number]; result: Result | null; note: string | null; label: string }
  | { kind: "schedule"; label: string; day: string; time: string | null; venue: string | null; more: number }
  | { kind: "text" };

const WD = ["ne", "po", "út", "st", "čt", "pá", "so"];
const isOurs = (team: string) => /l[aá]ny/i.test(team);
const plain = (s: string) => s.replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim();

// ------------------------------------------------------------------ text formatting

/** "ZS Rakovník" → "Zimní stadion Rakovník", "na ZS v Rakovníku" → "na zimním stadionu v Rakovníku". */
const venueWords = (s: string) =>
  s.replace(/\bna\s+ZS\s+v\b/g, "na zimním stadionu v").replace(/\bZS\s+v\b/g, "zimní stadion v").replace(/\bZS\b/g, "Zimní stadion");

/** Czech typography for dates and times in short texts (perex, card text). */
export const formatPerex = (text: string): string =>
  venueWords(text)
    // 2.9.2026 / 02.09.2026 / 2.9. → 2. 9. 2026 / 2. 9.
    .replace(/\b0?(\d{1,2})\.\s?0?(\d{1,2})\.(\s?(\d{4}))?/g, (_m, d, mo, _y, y) => `${d}. ${mo}.${y ? ` ${y}` : ""}`)
    // "od 20:15 hod." → "20:15", "16:45 hod." → "16:45"
    .replace(/\bod\s+(\d{1,2}:\d{2})\s*hod\.?/g, "$1").replace(/(\d{1,2}:\d{2})\s*hod\.?/g, "$1")
    // "20:15 - Zimní stadion" → "20:15, Zimní stadion"; "2026 20:15" → "2026, 20:15"
    .replace(/(\d{1,2}:\d{2})\s+[-–]\s+/g, "$1, ").replace(/(\d\.(?: \d{4})?)\s+(\d{1,2}:\d{2})/g, "$1, $2")
    .replace(/\s+([,.])/g, "$1").replace(/\s{2,}/g, " ").trim();

// ------------------------------------------------------------------ match reports

const SCORE_TITLE = /^(.+?)\s+(?:-|–|x|vs\.?)\s+(.+?)\s+(\d+)\s*:\s*(\d+)(.*)$/i;

const matchPreview = (n: NewsEntry): Extract<NewsPreview, { kind: "match" }> | null => {
  const m = matchOfReport(n.id) ?? (n.data.match ? allMatches.find((x) => x.slug === n.data.match) : undefined);
  if (m?.score) return { kind: "match", home: m.home, away: m.away, score: m.score, result: m.result, note: m.scoreNote, label: [m.exhibition?.label ?? m.competition, m.round].filter(Boolean).join(" · ") };
  const t = SCORE_TITLE.exec(n.data.title.trim());
  if (!t) return null;
  const [, home, away, a, b, rest] = t;
  const score: [number, number] = [Number(a), Number(b)];
  const side = isOurs(home!) ? "home" : isOurs(away!) ? "away" : null;
  const note = /kont/i.test(rest ?? "") ? "kont." : /sn|nájezd/i.test(rest ?? "") ? "sn" : /pp|prodl/i.test(rest ?? "") ? "pp" : null;
  return { kind: "match", home: home!.trim(), away: away!.trim(), score, result: resultOf(score, side), note, label: "" };
};

// ------------------------------------------------------------------ schedules and notices

const SCHEDULE_TITLE = /rozpis|trénink|trenink|příprav|program|víkend|šrot|soustředění/i;
const LABELS: [RegExp, string][] = [
  [/šrot/i, "Sběr šrotu"], [/program|víkend/i, "Program víkendu"], [/soustředění/i, "Soustředění"],
  [/rozpis|příprav/i, "Rozpis tréninků"], [/trénink|trenink/i, "Trénink"],
];
const DATE = /\b0?(\d{1,2})\.\s?0?(\d{1,2})\.\s?(\d{4})?/g;

const schedulePreview = (n: NewsEntry): Extract<NewsPreview, { kind: "schedule" }> | null => {
  if (!SCHEDULE_TITLE.test(n.data.title)) return null;
  const body = plain(`${n.data.excerpt ?? ""} ${n.body ?? ""}`);
  const dates = [...body.matchAll(DATE)].map((m) => ({ d: Number(m[1]), mo: Number(m[2]), y: m[3] ? Number(m[3]) : null, at: m.index! }))
    .filter((x) => x.d >= 1 && x.d <= 31 && x.mo >= 1 && x.mo <= 12);
  // the first date mentioned on or after publishing (titles like "Trénink 9.10.2021" repeat it in the body)
  const pub = n.data.date.slice(0, 10);
  const year0 = Number(pub.slice(0, 4));
  const iso = (x: { d: number; mo: number; y: number | null }) => {
    const y = x.y ?? (x.mo < Number(pub.slice(5, 7)) - 2 ? year0 + 1 : year0);
    return `${y}-${String(x.mo).padStart(2, "0")}-${String(x.d).padStart(2, "0")}`;
  };
  const unique = [...new Map(dates.map((x) => [iso(x), x])).entries()];
  const upcoming = unique.filter(([d]) => d >= pub);
  const first = (upcoming[0] ?? unique[0]);
  if (!first) return null;
  const [day, at] = first;
  const [y, mo, d] = day.split("-").map(Number) as [number, number, number];
  const wd = WD[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]!;
  const after = body.slice(at.at, at.at + 80);
  const time = /(\d{1,2}:\d{2})/.exec(after)?.[1] ?? /(\d{1,2}:\d{2})/.exec(body)?.[1] ?? null;
  const zs = /\bZS\s+(?:v\s+)?([A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ][\wáčďéěíňóřšťúůýž]+)/.exec(body);
  const town = zs?.[1]?.replace(/^Rakovníku$/, "Rakovník");
  const venue = town ? `Zimní stadion ${town}` : /v Lánech/i.test(body) ? "Lány a Vašírov".replace(/ a Vašírov/, /Vašírov/i.test(body) ? " a Vašírov" : "") : null;
  const label = LABELS.find(([rx]) => rx.test(n.data.title))?.[1] ?? "Klub";
  return { kind: "schedule", label, day: `${wd.toUpperCase()} ${d}. ${mo}.`, time, venue, more: Math.max(0, (upcoming.length || unique.length) - 1) };
};

// ------------------------------------------------------------------ topical photos

const firstIn = (dir: string) => assetsIn(dir)[0]?.image ?? null;
const TOPICS: { rx: RegExp; photo: string; alt: string }[] = [
  { rx: /winter classic/i, photo: "photos/winter-classic/tymove-foto-winter-classic.jpg", alt: "Týmové foto z Winter Classic pod širým nebem" },
  { rx: /otevřen\w* nebem|venkovn/i, photo: "photos/winter-classic/venkovni-kluziste.jpg", alt: "Venkovní kluziště s hráči HC Lány" },
];

const photoPreview = (n: NewsEntry): Extract<NewsPreview, { kind: "photo" }> | null => {
  // the article's own album from the old website
  const own = firstIn(`gallery/${n.id}`);
  if (own) return { kind: "photo", image: own, alt: "" };
  const topic = TOPICS.find((t) => t.rx.test(n.data.title));
  const image = topic ? assetOrNull(topic.photo) : null;
  return image ? { kind: "photo", image, alt: topic!.alt } : null;
};

// ------------------------------------------------------------------ public API

export const newsPreview = (n: NewsEntry): NewsPreview => matchPreview(n) ?? photoPreview(n) ?? schedulePreview(n) ?? { kind: "text" };

/** Card text: the excerpt in Czech typography; for reports without a real perex the goal scorers. */
export const cardText = (n: NewsEntry): string => {
  const ex = excerptOf(n);
  const r = n.data.report;
  // a perex that only repeats the scoreline ("HC Lány - HC Old Stars 6 : 7") says nothing new
  const isTitle = !ex || plain(ex).replace(/\s/g, "") === plain(n.data.title).replace(/\s/g, "") || SCORE_TITLE.test(plain(ex));
  if (r && isTitle) {
    const tally = new Map<string, number>();
    for (const g of r.goals) tally.set(g.scorer, (tally.get(g.scorer) ?? 0) + 1);
    if (tally.size) return `Branky: ${[...tally].map(([name, k]) => (k > 1 ? `${name} ${k}×` : name)).join(", ")}`;
    if (r.periods?.length) return `Třetiny ${r.periods.map((p) => `${p[0]}:${p[1]}`).join(", ")}`;
    return "";
  }
  if (isTitle) return "";
  return formatPerex(ex);
};

