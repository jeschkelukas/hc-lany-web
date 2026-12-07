// What a news card shows when the article has no cover photo of its own. Never an empty placeholder:
//   match     – report from a game: mini scoreboard (teams, big score, V/R/P) on the band
//   schedule  – training schedule / organisational note: big date and time, venue, more dates
//   photo     – a club photo that fits the topic (the article's own album, Winter Classic, …)
//   text      – nothing fits: a compact text card without a media part
// Plus a readable perex: "2.9.2026 od 20:15 hod. - ZS Rakovník" → "2. 9. 2026, 20:15, Zimní stadion Rakovník".
import type { ImageMetadata } from "astro";
import type { NewsEntry } from "./news";
import { allNews, excerptOf, newsTitle } from "./news";
import { matchOfReport } from "./archive";
import { allMatches } from "./matches";
import { assetOrNull, assetsIn } from "./images";
import { resultOf, type Result } from "./model";
import { dict, locale, tx } from "../i18n";
import { plainText as plain, reportDescription, repeatsTitle, SCORE_TITLE, scorerTally } from "./report-description";

export type NewsPreview =
  | { kind: "photo"; image: ImageMetadata; alt: string }
  | { kind: "match"; home: string; away: string; score: [number, number]; result: Result | null; note: string | null; label: string }
  | { kind: "schedule"; label: string; day: string; time: string | null; venue: string | null; more: number }
  | { kind: "text" };

const WD = ["ne", "po", "út", "st", "čt", "pá", "so"];
const isOurs = (team: string) => /l[aá]ny/i.test(team);

// ------------------------------------------------------------------ text formatting

/** "ZS Rakovník" → "Zimní stadion Rakovník", "na ZS v Rakovníku" → "na zimním stadionu v Rakovníku". */
const venueWords = (s: string) =>
  s.replace(/\bna\s+ZS\s+v\b/g, "na zimním stadionu v").replace(/\bZS\s+v\b/g, "zimní stadion v").replace(/\bZS\b/g, "Zimní stadion");

/** Czech typography for dates and times in short texts (perex, card text). */
export const formatPerex = (text: string): string => locale() === "en"
  ? text.replace(/<[^>]*(?:>|$)/g, " ").replace(/\s{2,}/g, " ").trim()
  : venueWords(text.replace(/<[^>]*(?:>|$)/g, " "))
    // 2.9.2026 / 02.09.2026 / 2.9. → 2. 9. 2026 / 2. 9.
    .replace(/\b0?(\d{1,2})\.\s?0?(\d{1,2})\.(\s?(\d{4}))?/g, (_m, d, mo, _y, y) => `${d}. ${mo}.${y ? ` ${y}` : ""}`)
    // "od 20:15 hod." → "20:15", "16:45 hod." → "16:45"
    .replace(/\bod\s+(\d{1,2}:\d{2})\s*hod(?:in[ay]?|\.)?(?![a-zá-ž])/gi, "$1").replace(/(\d{1,2}:\d{2})\s*hod(?:in[ay]?|\.)?(?![a-zá-ž])/gi, "$1")
    // "20:15 - Zimní stadion" → "20:15, Zimní stadion"; "2026 20:15" → "2026, 20:15"
    .replace(/(\d{1,2}:\d{2})\s+[-–]\s+/g, "$1, ").replace(/(\d\.(?: \d{4})?)\s+(\d{1,2}:\d{2})/g, "$1, $2")
    .replace(/\s+([,.])/g, "$1").replace(/\s{2,}/g, " ").trim();

// ------------------------------------------------------------------ match reports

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
  const dayText = locale() === "en" ? `${["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][new Date(Date.UTC(y, mo - 1, d)).getUTCDay()]} ${d} ${["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][mo - 1]}` : `${wd.toUpperCase()} ${d}. ${mo}.`;
  return { kind: "schedule", label, day: dayText, time, venue, more: /Rozpis|Program/.test(label) ? Math.max(0, (upcoming.length || unique.length) - 1) : 0 };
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
  return image ? { kind: "photo", image, alt: tx(topic!.alt) } : null;
};

// ------------------------------------------------------------------ public API

export const newsPreview = (n: NewsEntry): NewsPreview => matchPreview(n) ?? photoPreview(n) ?? schedulePreview(n) ?? { kind: "text" };

/** Card text: the excerpt in Czech typography; for reports without a real perex the goal scorers. */
export const cardText = (n: NewsEntry): string => {
  const ex = excerptOf(n);
  const r = n.data.report;
  // a perex that only repeats the scoreline ("HC Lány - HC Old Stars 6 : 7") says nothing new
  const isTitle = repeatsTitle(ex, n.data.title, locale());
  if (r && isTitle) {
    const tally = scorerTally(r.goals.map((g) => g.scorer));
    if (tally.length) return `${locale() === "en" ? "Goals" : "Branky"}: ${tally.join(", ")}`;
    if (r.periods?.length) return dict().news.periods(r.periods.map((p) => `${p[0]}:${p[1]}`).join(", "));
    return "";
  }
  if (isTitle) return "";
  const t = formatPerex(ex);
  return /[\p{L}\d]{3}/u.test(t) ? t : "";
};

/**
 * Meta description of a match report whose perex only repeats the scoreline: competition, date,
 * score and scorers (or periods) of the linked game. Null for other articles, or when the game
 * data adds nothing; the page then keeps its usual description.
 */
export const reportMetaDescription = (n: NewsEntry): string | null => {
  if (!repeatsTitle(excerptOf(n), newsTitle(n), locale())) return null;
  const m = matchOfReport(n.id) ?? (n.data.match ? allMatches.find((x) => x.slug === n.data.match) : undefined);
  if (!m?.score) return null;
  const competition = m.exhibition?.label ?? (m.competitionId === "reporty" && !/bnb/i.test(m.competition) ? null : m.competition);
  const scorers = m.report?.goals.map((g) => g.scorer) ?? (m.goals ?? []).flatMap((g) => (g.ours && g.scorer ? [g.scorer] : []));
  return reportDescription({ competition: competition ? tx(competition) : null, date: m.date, home: m.home, away: m.away, score: m.score, scoreNote: tx(m.scoreNote), scorers,
    // periods of a forfeited game do not add up to its score; estimated ones are not facts
    periods: m.scoreNote === "kont." || m.periodsEstimated ? null : m.periods }, locale());
};

// ------------------------------------------------------------------ filters on /aktuality/

/** Filter of the news list: reports from games, club notices (trainings, programmes, season reviews)
 *  and events (tournaments, Winter Classic, friendlies, scrap collection, trips). */
export type NewsTopic = "reporty" | "klub" | "akce";
const FILTER_IDS: (NewsTopic | null)[] = [null, "reporty", "klub", "akce"];
/** Filters with labels in the current language. */
export const newsFilters = () => FILTER_IDS.map((id) => ({ id, label: dict().news.filters[id ?? "all"]! }));
const EVENT = /turnaj|cup\b|pohár|classic|přátelské|šrot|vyjížďk|bál|ples|\bpf\b/i;
export const newsTopic = (n: NewsEntry): NewsTopic => n.data.topic ?? (matchPreview(n) ? "reporty" : EVENT.test(n.data.title) ? "akce" : "klub");

export const NEWS_PAGE = 24;
export const newsOf = (topic: NewsTopic | null): NewsEntry[] => (topic ? allNews.filter((n) => newsTopic(n) === topic) : allNews);
export const newsPageCount = (topic: NewsTopic | null) => Math.max(1, Math.ceil(newsOf(topic).length / NEWS_PAGE));
export const newsListHref = (topic: NewsTopic | null, page = 1) => `/aktuality/${topic ? `${topic}/` : ""}${page > 1 ? `strana/${page}/` : ""}`;
export const newsSlice = (topic: NewsTopic | null, page: number) => newsOf(topic).slice((page - 1) * NEWS_PAGE, page * NEWS_PAGE);
/** First page on which each year's articles start (for the year chips), per filter. */
export const newsYears = (topic: NewsTopic | null) => {
  const out: { year: string; page: number }[] = [];
  newsOf(topic).forEach((n, i) => {
    const year = n.data.date.slice(0, 4);
    if (!out.some((y) => y.year === year)) out.push({ year, page: Math.floor(i / NEWS_PAGE) + 1 });
  });
  return out;
};
