# HC Lány – club website

The website of **HC Lány**, an amateur ice hockey club from Lány near Rakovník (Czech Republic), where hockey has been played since the 1934/35 season – first on the castle pond, today in the **BNB Cup 2nd league** at the Rakovník ice rink.

**Website:** `https://hc-lany.pages.dev` *(placeholder – the final address will be announced at launch)*

| Desktop, light | Desktop, dark |
| --- | --- |
| ![Home page, light theme](docs/screenshots/home-light.jpg) | ![Home page, dark theme](docs/screenshots/home-dark.jpg) |
| ![Match detail with score, periods and goal timeline](docs/screenshots/match-light.jpg) | ![Statistics: scoring and goalies](docs/screenshots/stats-dark.jpg) |

| Mobile, light | Mobile, dark | Past seasons |
| --- | --- | --- |
| ![Home page on a phone](docs/screenshots/home-mobile-light.jpg) | ![League table on a phone](docs/screenshots/table-mobile-dark.jpg) | ![Past seasons with the placement chart](docs/screenshots/seasons-light.jpg) |

| English version | English menu on a phone |
| --- | --- |
| ![League table on the English site](docs/screenshots/standings-en-light.jpg) | ![Menu with the CS/EN switch on a phone](docs/screenshots/menu-en-mobile-light.jpg) |

## Features

- **Live scores** on match day – the score, periods and goals update in the page while the game is on.
- **Current season** from GameStats: schedule and results, league table with recent form, scoring and goalie statistics, match details with goal timeline, line-ups and match facts.
- **Past seasons since 2006/07**: schedules, tables, scoring and placements of every season (A/B teams and juniors separately), a chart of the club's league placements, tournaments.
- **Player profiles** for current and former players: career in HC Lány season by season, game log, goalie stats, careers in other clubs where publicly documented.
- **News** with 460+ articles and match reports migrated from the old club website, filters and an RSS feed.
- **Club**: history since 1934, committee, documents, meeting minutes, partners, contact.
- **Gallery**: 54 photo albums from the old club website (884 photos) with a lightbox, links to the club's Rajče albums, YouTube videos and Instagram.
- **New albums and videos announce themselves**: once an hour the workflow reads the public Rajče and YouTube feeds; a new album or video is added to the gallery and gets a short news item („Nové fotky: …“ / „Nové video: …“). No API keys.
- **Czech and English**: the whole site in both languages (`/` and `/en/`), a CS/EN switch that keeps you on the same page, hreflang and a sitemap.
- Light and dark theme (follows the system or a manual choice), mobile first, accessible (keyboard, screen readers, WCAG AA contrast with one documented exception), no tracking.

## Technology

- **[Astro](https://astro.build)** – static site, TypeScript, no UI framework; only small vanilla-JS islands (theme switch, menu, sortable tables, countdown, live score, photo viewer, hero animation).
- **[Cloudflare Pages](https://pages.cloudflare.com)** – builds every push to `main` and serves the site; one Pages Function (`/api/live`) for live scores.
- **[GitHub Actions](https://docs.github.com/actions)** – refreshes the data from GameStats every 15 minutes (only when something changed) and commits it, so every state of the data is in git history.
- **Data** from the public pages of [GameStats](https://mini.gamestats.cz/i/bnb-cup) (BNB Cup) and from the club's previous website (`hclany.estranky.cz`).
- **Design system** in [`design-system/`](design-system/README.md): brand book, design tokens, components.
- How the data update, live scores, the two languages and limits work in detail: [`docs/architecture.md`](docs/architecture.md).

```
GitHub Actions (every 15 min) ── GameStats ──▶ commit data/ when it changed
push to main ──▶ Cloudflare Pages: npm run build ──▶ static site + /api/live
```

## Run it locally

Requires Node 22+.

```sh
npm install
npm run dev              # http://localhost:4321
npm run build            # static site in dist/ (fails on a broken internal link)
npm run preview          # serve dist/
npm run data:update      # fresh data from GameStats
npm run cf:dev           # dist/ + the /api/live function via wrangler (no account needed)
```

| Command | What it does |
| --- | --- |
| `npm run check` | TypeScript and template diagnostics (`astro check`). |
| `npm run data:gate` | Would the scheduled data update run now? Prints the reason. |
| `npm run tokens` | Regenerates the CSS custom properties from `design-system/tokens.json`. |
| `npm run links:external` | Checks every external link in `dist/`. |
| `npm run bench:fixtures`, `npm run bench:cpu` | Measures the CPU time of `/api/live` against real pages (it has to stay well under the 10 ms of the free plan). |
| `npm run migrate` | Re-runs the migration from the old website (slow and polite; not needed for normal work). |
| `npm run media:update` | Reads the Rajče and YouTube feeds; adds new albums / videos and their news items (once an hour in GitHub Actions). |
| `npm run gallery:check` | Compares the local photo albums with the originals on the old website. |
| `npm run i18n:routes` | Regenerates the English route twins in `src/pages/en/` after a page was added or renamed. |
| `I18N_MISSES=1 npm run build` | Lists data strings without an English translation in `notes/i18n-misses.txt`. |
| `npm run players` | Lists player names that might be the same person (decisions go to `data/players/identities.json`). |

## Repository layout

```
src/
  pages/              routes (Czech URLs: /zapasy/, /tabulka/, /statistiky/, /soupiska/, /sezony/, /aktuality/, /klub/…)
  pages/en/           English twins (/en/games/, /en/standings/…), generated by npm run i18n:routes
  i18n/               UI texts (cs.ts, en.ts), translations of data strings (data-en.ts), URL mapping
  components/         Astro components, named as in the design system
  lib/                data loading and view models
  content/news/       news articles (Markdown)
  content/news-en/    their English versions (same file name)
  assets/             images (optimised to AVIF/WebP at build time)
  styles/             tokens.css (generated) and global.css
data/
  gamestats/          current season from GameStats (written by the update)
  manual/             hand-edited data: fixtures, exhibition games, penalties, table corrections
  seasons/            past seasons, one file per season
  players/            player identity decisions, careers in other clubs
  club/  gallery/     club section and photo albums
scripts/              data update, GameStats parsers, migration, checks
functions/api/live.js Pages Function for live scores
.github/workflows/    the scheduled data update
design-system/        brand book, tokens, components, assets
public/               files served as they are (documents, redirects of old URLs)
```

## Editing content

- **Fixtures and exhibition games** of the current season: `data/manual/season-2026-27.json`; penalties and notes of a game: `data/manual/match-extras.json`.
- **News**: add a Markdown file to `src/content/news/` (frontmatter `title`, `date`, `category`, optional `cover`, `excerpt`, `match`). For the English site add a file with the same name to `src/content/news-en/` (`title`, optional `excerpt`); without it the English site shows the Czech text marked „Available in Czech only“.
- **Texts of the interface**: `src/i18n/cs.ts` and `src/i18n/en.ts`; a new data string that needs an English version goes to `src/i18n/data-en.ts`.
- **Club data**: `data/club/*.json`, documents in `public/dokumenty/`.
- **Hide an album or video** that appeared automatically: add its URL (or YouTube id) to `data/manual/media-hidden.json`.
- **Corrections of past tables**: `data/manual/table-fixes.json` and `data/manual/league-tables.json` (with sources).
- **Club archive (chairman)**: `data/manual/club-archive.json` holds seasons the old website never had (2004/05, 2005/06) and patches of migrated seasons (game fixes, rosters, goalie stats, team staff, birth years only), applied by `src/lib/season-files.ts` on top of `data/seasons/` so a re-migration keeps them; its photos are in `data/gallery/club-archive.json`. The source is not public and is cited as text (`"archiv-klubu"` → "archiv klubu (předseda)"), never as a link.
- **Player identities**: `data/players/identities.json` (`merge` / `separate`); careers in other clubs: `data/players/external.json` (hockey data with a public source only).

`npm run build` must pass after every change.

## Data sources and credits

- Current season statistics, player photos and team logos: [GameStats](https://mini.gamestats.cz/i/bnb-cup) (public pages, read politely every 15 minutes at most).
- Past seasons, articles, documents and photos: the club's previous website `hclany.estranky.cz`, written by club members over many years.
- League tables 2024/25 and 2025/26: BNB Cup on LeagueRepublic (`https://bnbcup.leaguerepublic.com`).
- Photos: HC Lány club albums (Rajče), Winter Classic 2026.
- Careers in other clubs: public player pages of hokej.cz and other public sources, linked on each profile.
- Fonts: Barlow and Barlow Condensed (SIL Open Font License); icons in the style of Lucide (ISC).

## License

- **Code** (everything except the content below): [MIT](LICENSE).
- **Content** – texts, photos, logo, documents and club data in `src/content/`, `src/assets/`, `data/`, `public/dokumenty/` and `design-system/assets/`: © Hokejový klub Lány, z.s., all rights reserved. Player photos and team logos from GameStats belong to their owners. Please ask the club before reusing them: `hclany@seznam.cz`.
