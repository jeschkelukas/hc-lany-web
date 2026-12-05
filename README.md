# HC Lány – website

The website of the ice hockey club **HC Lány** (Lány near Rakovník, founded 1934): the current
season of the BNB Cup 2nd league with live scores from GameStats, the whole archive of the old
club website (hclany.estranky.cz) from season 2006/07, player profiles with their careers, news,
club history, documents and a photo gallery.

- **Astro 7** static site (`output: "static"`), TypeScript, no UI framework – small vanilla-JS islands
  only (theme switch, menu, sortable tables, countdowns, live score, photo viewer, hero animation).
- **Data in git, built by Cloudflare Pages**: GitHub Actions refreshes the GameStats data and commits
  it when it changed; every push to `main` is built and deployed by Cloudflare Pages (Git
  integration), which also runs one Pages Function, `/api/live`. Everything also runs locally without
  any account.
- Design system "HC Lány", direction A – *Dres*; tokens in `src/styles/design/tokens.json`,
  generated into CSS custom properties (`npm run tokens`).
- Site text is Czech; code, comments and this README are English.

## Quick start

Requires Node 22 or newer (`.nvmrc`).

```sh
npm install
npm run dev            # http://localhost:4321, live reload
npm run build          # static site in dist/ + internal link check (fails on a broken link)
npm run preview        # serve dist/ locally
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Astro dev server. |
| `npm run build` | `astro build`, then `scripts/check-links.mjs` checks every internal link and `#fragment` in `dist/`. |
| `npm run preview` | Serves the built `dist/`. |
| `npm run check` | `astro check` (TypeScript and template diagnostics). |
| `npm run data:update` | Downloads the current season from GameStats into `data/gamestats/snapshot.json` and player photos / team logos into `src/assets/gamestats/`. |
| `npm run data:gate` | The quick check of the workflow: would a data update run now? (prints the reason) |
| `npm run cf:dev` | `wrangler pages dev dist` – the built site plus the Pages Function `/api/live` on http://localhost:8788. |
| `npm run preview:live` | `build`, then `cf:dev`. |
| `npm run bench:fixtures`, `npm run bench:cpu` | Save real GameStats pages and measure the CPU time of `/api/live` (see *CPU budget*). |
| `npm run migrate` | Re-runs the migration from the old website (see *Migration*). Slow and polite; not needed for normal work. |
| `npm run links:external` | Checks every external link in `dist/` (redirects, dead links) and prints a summary; `--out file.json` for details. |
| `npm run links:fix` | Writes the fixes from `data/manual/external-links.json` (redirect targets, https) into the migrated files and lists dead links in `data/migration-report.md`. Runs at the end of `npm run migrate`. |
| `npm run players` | Rebuilds `data/players/needs-review.json` (player identities to check). |
| `npm run tokens` | Regenerates `src/styles/tokens.css` from the design tokens. |

`wrangler` is a dev dependency, so `cf:dev` needs no global install and no login.

Typical local loop: `npm run data:update` (fresh GameStats data) → `npm run dev` → `npm run build` →
`npm run preview` (or `npm run cf:dev` to try `/api/live` too).

## Project layout

```
data/                      all content data (JSON / Markdown), edited by hand or written by scripts
  gamestats/snapshot.json  current season from GameStats (+ archive/ with daily copies, 30 days)
  manual/                  hand-edited data for the current season (see "Editing data")
  seasons/                 archive of the old website, one file per season + index.json
  players/                 identity decisions, review lists, outside careers
  club/                    committee, documents, minutes, partners, contact, links, history text
  gallery/                 local albums (albums.json) and Rajče / YouTube links (external.json)
  migration-report.md      what the migration could not do, and why
src/
  content/news/            news articles (Markdown, content collection "news")
  assets/                  images (processed by astro:assets: AVIF/WebP, srcset)
  lib/                     data loading and view models (current season, archive, people, stats…)
  components/              Astro components (design system primitives and page parts)
  pages/                   routes
  styles/                  tokens.css (generated) and global.css
scripts/
  update.mjs               npm run data:update
  gamestats/               GameStats parsers, guards, gate rules (plan.mjs), lean reader for /api/live
  gate.mjs                 quick check before the data update (GitHub Actions)
  data-changed.mjs         commit only real data changes (GitHub Actions)
  migrate/                 migration from hclany.estranky.cz
  players.mjs              identity review
  check-links.mjs          internal link checker
functions/api/live.js      Pages Function: live score of today's game
.github/workflows/         update.yml: the data update (gate → data:update → commit)
public/                    files served as they are (documents, favicon, live.js)
```

## Pages

| URL | Page |
| --- | --- |
| `/` | Home: hero with the waving jersey, match centre (next game, live, last result), table, top scorers, news, Winter Classic, photos and videos. |
| `/zapasy/`, `/zapasy/<sezona>/` | Schedule and results of the current season / an archived season. |
| `/zapas/YYYY-MM-DD-<souper>/` | Match detail: scoreboard (live on match day), facts, goal timeline, line-ups, club report. Archived games get a detail page when a report exists. |
| `/tabulka/`, `/tabulka/<sezona>/` | League table. |
| `/statistiky/`, `/statistiky/<sezona>/` | Scoring and goalies. |
| `/soupiska/` | Current roster by position and every player in the club's history A–Z. |
| `/hrac/<slug>/` | Player profile: career by season (each season links to the archive), outside career, game log. |
| `/sezony/`, `/sezony/<sezona>/` | All seasons since 2006/07: schedule, table, scoring, goalies, trainings, other tables, tournaments. |
| `/klub/` | History, committee, documents, minutes, partners, contact. |
| `/galerie/`, `/galerie/<album>/` | Albums from the old website (stored locally), Rajče albums and YouTube playlists (links). |
| `/aktuality/`, `/aktuality/strana/<n>/`, `/aktuality/<slug>/` | News, 24 per page; match reports link to their game. RSS at `/aktuality/rss.xml`. |
| `/build.json`, `/data/snapshot.json` | Machine endpoints for the automation (see below). |
| `/api/live?slug=<match>` | Pages Function: live score of today's game. |

Season ids in URLs are like `2025-26`; URLs have no diacritics and always end with `/`.

## Automation (GameStats → website)

The current season comes from the public GameStats pages of the BNB Cup
(`https://mini.gamestats.cz/i/bnb-cup`, no login). The logic is a port of the club's previous
automation and keeps its rules:

- **Parsers** (`scripts/gamestats/`): schedule, league matches, standings, team scoring (columns
  found by header names), match pages (goals, assists, penalties, line-ups, goalies), player pages
  (seasons, game log incl. penalty minutes).
- **Guards** (`scripts/gamestats/snapshot.mjs`): within one season numbers never go down (games
  played, goals, points, a finished score); thinner data than the previous snapshot is treated as a
  GameStats glitch and the previous values are kept. Every state is in git history.
- **Periods are 15 minutes**: GameStats shows a running clock (23:46), the site shows the time
  within the period (2nd period 8:46) – `scripts/gamestats/clock.mjs`.
- **Hand-edited extras**: penalties and notes per game (`data/manual/match-extras.json`),
  exhibition games such as Winter Classic (`data/manual/season-2026-27.json`).

### How it runs (GitHub Actions + Cloudflare Pages)

```
cron-job.org (every 15 min) ──workflow_dispatch──▶ GitHub Actions "Update data" (.github/workflows/update.yml)
   (+ backup schedule :40)                           1. gate: public GameStats schedule vs. committed snapshot
                                                     2. only when needed: npm run data:update (guards)
                                                     3. only when the data really changed: commit to main
                                                        (github-actions[bot], git pull --rebase, push)
                                                               │
every push to main (code or data) ──Git integration──▶ Cloudflare Pages build: npm run build → dist/ deployed

Browser on match day ──polls──▶ /api/live (Pages Function, cached 30 s) ──▶ GameStats
```

- **Data are versioned in git.** `data/gamestats/snapshot.json` and the photos/logos in
  `src/assets/gamestats/` are committed by the workflow; git history is the backup of every state, and
  the committed snapshot is the baseline of the guards. No secrets anywhere: GameStats pages are public,
  the workflow pushes with its own `GITHUB_TOKEN`, Cloudflare builds through its GitHub app. No deploy
  hook, no Cloudflare token on GitHub, no cron worker, no KV.
- **Gate** (`scripts/gate.mjs`, rules in `scripts/gamestats/plan.mjs`): the full update runs when a
  result is new or changed, a game of ours was added / moved / removed, a new season started, at the
  daily refresh (first run after 04:00 Prague time: late corrections, rosters, player pages) or when
  forced (workflow inputs `force`, `refresh_games`). Any error in the gate means "update".
- **Commit only on change** (`scripts/data-changed.mjs`): every update stamps a new `updatedAt`; if
  nothing else changed the committed snapshot is restored and nothing is pushed. So Cloudflare builds
  only when the data changed (and on code pushes).
- **Live games** never need a build: the match page and the home page poll `/api/live`
  (`public/live.js`: every 30 s while live, every 2 min otherwise, only on match day) and reload once
  the game is final; the final result then comes with the next data commit (within 15 minutes).
- If GameStats is down, `data:update` fails, nothing is committed and the site keeps the last data.

**Expected usage** (free plans): GitHub Actions is free for public repositories; a quiet run (gate
only) takes about 20 s, a full update 1–2 min. Data commits, and therefore Cloudflare Pages builds:
about 2–3 per game week (result, corrections, daily refresh when something changed) plus code
pushes – roughly 15–40 builds a month against the free limit of 500 builds a month. `/api/live` is
requested only on match days and cached for 30 s: a few hundred function requests per game, far below
the free 100,000 requests a day.

### CPU budget (`/api/live`)

Pages Functions on the free plan get **10 ms of CPU per request** (waiting for the network does not
count). `/api/live` therefore stays lean: it reads the schedule with `leanSchedule()`
(`scripts/gamestats/lean.mjs`: `indexOf` to our league section and only our ~20 rows, no DOM parser,
no pass over the whole page; the full parser is only the fallback), parses one match page, computes the
Prague date without `Intl` (expensive on first use in a fresh isolate) and caches the answer 30 s at
the edge. Everything heavy (all match pages, rosters, player pages, the archive) runs in GitHub
Actions and in the Pages build, where no such limit applies.

Measured on 5 Dec 2026 with real GameStats pages (130 kB schedule, 30 kB match page), Node 22 on an
Apple M-series laptop, mocked network (`npm run bench:fixtures && npm run bench:cpu`, CPU time from
`process.cpuUsage`):

| Request | first (cold isolate) | later (median) |
| --- | --- | --- |
| `/api/live`, cache miss on match day (schedule + match page) | 3–5.5 ms | 1.4 ms |
| `/api/live`, cache miss on other days (schedule only) | 2–3.5 ms | 0.9 ms |
| `/api/live`, cache hit | 0.2 ms | 0.1 ms |

Cold parsers alone: lean schedule 1.1 ms, a match page 1.2 ms; warm: 0.11 ms, 0.18 ms (the full
`parseSchedule` would be 0.35 ms). The match page is parsed only for a game that is live or today –
other games are in the static pages already. Cloud CPUs can be slower than a laptop: the first
request of a fresh isolate on match day is the only case that could come near 10 ms; every request
within 30 s after it is a cache hit. After launch, the real numbers are in the Cloudflare dashboard
(Workers & Pages → the project → Functions → Metrics → CPU time); check them on the first match day.
If it ever stopped fitting, the fallback is to serve `/api/live` from a precomputed JSON or to switch
to Workers Paid (USD 5 a month, 30 s CPU).

### Going live – what the club does (nothing has been created yet)

Nothing has been created, pushed or deployed. Steps, in order:

1. **GitHub**: create a public repository and push this one to `main` (Claude does this only after
   the club agrees). In the repo: Settings → Actions → General → Workflow permissions → *Read and
   write permissions* (the workflow commits data).
2. **Cloudflare account** (free) → Workers & Pages → Create → Pages → **Connect to Git** → choose the
   repository → production branch `main`.
   - Framework preset: Astro (or none)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable: `NODE_VERSION` = `22` (`.nvmrc` says the same); optionally `SITE_URL` =
     the public address (canonical URLs, RSS), e.g. `https://hc-lany.pages.dev` or the club's domain.
   - The Pages Function in `functions/` (`/api/live`) is picked up automatically; `wrangler.toml`
     holds its variables. `public/_redirects` keeps the old URLs (/novinky/, /tym/, /archiv/) working.
   - Optional: Settings → Builds → *Build watch paths* can skip builds for commits that touch only
     docs.
3. **cron-job.org**: create a job every 15 minutes at :02, :17, :32, :47 that starts the workflow:
   - URL: `https://api.github.com/repos/<owner>/<repo>/actions/workflows/update.yml/dispatches`
   - Method `POST`, body `{"ref":"main"}`
   - Headers: `Accept: application/vnd.github+json`, `Authorization: Bearer <token>`,
     `X-GitHub-Api-Version: 2022-11-28`
   - Token: a fine-grained personal access token limited to this repository with *Actions: Read and
     write*. The club creates it and enters it only in cron-job.org – never into the repository, an
     issue or a chat. Disable the old job of the previous widget repository when the new site is live.
4. **Check**: Actions → *Update data* → *Run workflow* (with `force`) – it should commit data and
   Cloudflare should build that commit; `https://<site>/api/live` answers with JSON.
5. **Domain** (optional): Pages project → Custom domains.

### Secrets and environment variables

| Name | Where | Secret | Purpose |
| --- | --- | --- | --- |
| `SITE_URL` | Pages env, local shell | no | Public URL: canonical links and RSS. |
| `GAMESTATS_URL` | `wrangler.toml` vars | no | GameStats league URL read by `/api/live`. |
| `REFRESH_GAMES` | workflow input, local shell | no | `1` = re-download all match pages, not only those of the last two weeks. |
| `DAILY` | set by the gate | no | `1` = daily refresh: read player pages even if nothing changed. |
| `FORCE` | workflow input | no | Run the full update even if the gate sees nothing new. |

There are no secrets in this project. The only token – the one cron-job.org uses to start the
workflow – lives in cron-job.org and is entered there by the club. Local values for `wrangler pages
dev` would go to `.dev.vars` (in `.gitignore`). No token or other secret belongs in the repository or
in log output.

## Editing data

- **Current season fixtures, exhibitions** – `data/manual/season-2026-27.json` (rounds, byes,
  exhibition games such as Winter Classic with venue, ice time and article).
- **Penalties and notes of a game** – `data/manual/match-extras.json`, keyed by the match slug
  (`YYYY-MM-DD-<souper>`).
- **Roster names and GameStats ids** – `data/manual/roster.json`.
- **News** – add `src/content/news/<slug>.md` with frontmatter `title`, `date`, `category`
  (`hc-lany`, `bnb-cup`, `klub`, `ostatni`), optional `cover` (path to an image in `src/assets/`),
  `excerpt` and `match` (slug of the game the article is about).
- **Club** – `data/club/*.json` (committee, documents, minutes, partners, contact, links) and
  `data/club/historie.md`. Documents live in `public/dokumenty/`.
- **External links** – `data/manual/external-links.json`: `replace` (old URL → current URL), `unlink`, `broken`. Partner URLs there were verified by the club. After a change run `npm run links:fix`.
- **Player identities** – see below.

After editing, `npm run build` must pass (it fails on a broken internal link).

### Player identities

Players are merged across seasons by name (`src/lib/identity.mjs`): letter case and diacritics are
ignored; "ml." and "st." are different people; swapped first/last names and probable typos are
**never merged automatically** – they are listed in `data/players/needs-review.json`
(`npm run players`). Decide them in `data/players/identities.json`:

```json
{ "merge": [["Jan Mairych", "Jan Mayrich"]], "separate": [["Jiří Švácha", "Jiří Švácha ml."]] }
```

Outside careers (other clubs and leagues) are in `data/players/external.json` – only hockey data
confirmed by name + region/club + age, never birth dates or other personal data. Unconfirmed finds
wait in `data/players/external-needs-review.json`; sources and method in
`data/players/external-research.md`.

## Migration from the old website

`npm run migrate` (`scripts/migrate/`) crawls hclany.estranky.cz politely (robots.txt respected,
one request at a time with pauses, cached in `.cache/`, no login) and writes:
articles to `src/content/news/` (original texts, images to `src/assets/news/`), match reports
parsed into the article frontmatter (scorers, periods, penalties – the site attaches them to the
games), seasons to `data/seasons/`, club data to `data/club/`, documents to `public/dokumenty/`,
photo albums to `data/gallery/` + `src/assets/gallery/`, and links to Rajče albums and YouTube
playlists (links only, nothing copied). Everything it could not do is listed in
`data/migration-report.md`.

## Home page animation

The hero photo (the back of an HC Lány jersey) gently waves via a small WebGL shader
(`src/components/HeroFlutter.astro`). It starts only after the page has loaded and the browser is
idle, never delays the content, pauses when off screen or in a background tab, and is skipped with
`prefers-reduced-motion`, Save-Data or without WebGL – the static photo is always there underneath.

**To turn it off**, set `HERO_FLUTTER = false` in `src/lib/nav.ts`.

## Design and accessibility

- Tokens → CSS custom properties: light in `:root`, dark in `[data-theme="dark"]` and in
  `prefers-color-scheme: dark` when the user keeps "Systém".
- Result and state badges (V / R / P in tables, form, ticker and game logs; LIVE) carry white
  text in both themes. The dark theme keeps the lighter fills – win `#4ccb8f`, loss `#ff7a6b`,
  draw `#a6abcb`, live `#ff5c4d` – with white letters (`on-result`, `on-live` = `#ffffff`). That is
  an explicit decision of the club even though white on these fills is below 4.5:1 (about 1.9–3:1);
  the letter (V/R/P, LIVE) always carries the meaning, never the colour alone. Source of truth:
  `src/styles/design/tokens.json` → `npm run tokens`.
- Theme switch Systém / Světlý / Tmavý in the menu, stored in `localStorage` (`hl-theme`), applied
  by an inline script before the first paint (no flash).
- Mobile first; below 900 px a *Menu* button opens a drawer, from 900 px the full navigation. No
  bottom bar.
- Player portraits use the duotone `hl-duo`; colour only in the profile header. The club logo is
  the original file, never redrawn.
- Visible focus everywhere, skip link, alt texts, tables with captions, WCAG AA contrast in both
  themes; wide tables scroll inside their own box, the page never scrolls sideways.
