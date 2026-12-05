# HC Lány – website

The website of the ice hockey club **HC Lány** (Lány near Rakovník, founded 1934): the current
season of the BNB Cup 2nd league with live scores from GameStats, the whole archive of the old
club website (hclany.estranky.cz) from season 2006/07, player profiles with their careers, news,
club history, documents and a photo gallery.

- **Astro 7** static site (`output: "static"`), TypeScript, no UI framework – small vanilla-JS islands
  only (theme switch, menu, sortable tables, countdowns, live score, photo viewer, hero animation).
- **Cloudflare-first**: Cloudflare Pages (static files + one Pages Function `/api/live`) and a small
  Cron Worker that decides when to rebuild. Everything also runs locally without any account.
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
| `npm run data:pull` | Copies the deployed site's `/data/snapshot.json` into `data/gamestats/snapshot.json` (to commit the live data into git). |
| `npm run build:cf` | The Cloudflare Pages build command: soft `data:update` (a GameStats outage only warns), then `build`. |
| `npm run cf:dev` | `wrangler pages dev dist` – the built site plus the Pages Function `/api/live` on http://localhost:8788. |
| `npm run cron:dev` | The cron worker locally (`wrangler dev --test-scheduled`); trigger a run with `curl "http://localhost:8787/__scheduled"`, see the gate decision with `curl http://localhost:8787/`. |
| `npm run migrate` | Re-runs the migration from the old website (see *Migration*). Slow and polite; not needed for normal work. |
| `npm run links:external` | Checks every external link in `dist/` (redirects, dead links) and prints a summary; `--out file.json` for details. |
| `npm run links:fix` | Writes the fixes from `data/manual/external-links.json` (redirect targets, https) into the migrated files and lists dead links in `data/migration-report.md`. Runs at the end of `npm run migrate`. |
| `npm run players` | Rebuilds `data/players/needs-review.json` (player identities to check). |
| `npm run tokens` | Regenerates `src/styles/tokens.css` from the design tokens. |

`wrangler` is a dev dependency, so `cf:dev` and `cron:dev` need no global install and no login.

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
  gamestats/               GameStats parsers, guards, build plan (shared with the cron worker)
  migrate/                 migration from hclany.estranky.cz
  players.mjs              identity review
  check-links.mjs          internal link checker
functions/api/live.js      Pages Function: live score of today's game
workers/cron/              Cron Worker: the rebuild gate (+ its own wrangler.toml)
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
  GameStats glitch and the previous values are kept. Daily copies in `data/gamestats/archive/`.
- **Periods are 15 minutes**: GameStats shows a running clock (23:46), the site shows the time
  within the period (2nd period 8:46) – `scripts/gamestats/clock.mjs`.
- **Hand-edited extras**: penalties and notes per game (`data/manual/match-extras.json`),
  exhibition games such as Winter Classic (`data/manual/season-2026-27.json`).

### How it runs on Cloudflare

```
Cron Worker (every 15 min) ──reads──▶ GameStats schedule + deployed /build.json
        │  plan.mjs decides: new result → rebuild now; live game → hourly; otherwise every 6 h
        ▼
Pages deploy hook ──▶ Pages build: npm run build:cf
                         1. data:update (baseline = deployed /data/snapshot.json, guards)
                         2. astro build + link check
                         3. dist/ deployed, incl. /build.json and /data/snapshot.json

Browser on match day ──polls──▶ /api/live (Pages Function, cached 30 s) ──▶ GameStats
```

- The **gate** keeps the number of builds well under the Pages free limit (500 builds / month):
  roughly 120 scheduled builds a month plus one per result and a few during live games. The
  running score of a live game never needs a build – the match page polls `/api/live`
  (`public/live.js`: every 30 s while live, every 2 min otherwise, only on match day) and reloads
  itself once the game is final.
- **Data persistence**: the Pages build starts from the deployed `/data/snapshot.json`
  (`SNAPSHOT_URL`), so the guards always compare with what is live, even though git holds an older
  snapshot. With the optional KV namespace the worker also keeps a daily copy of the snapshot for 90
  days. Run `npm run data:pull` now and then to commit the live data into git.
- If anything in the gate fails, it rebuilds (a broken check never freezes the site); if GameStats
  is down during a build, `build:cf` keeps the previous data and still builds.

### Deploying to Cloudflare (not done yet – needs the club's account)

Nothing has been created or deployed. When the club decides to go live:

1. Push this repository to GitHub/GitLab and create a **Cloudflare Pages** project from it
   (Workers & Pages → Create → Pages → Connect to Git).
   - Build command: `npm run build:cf`
   - Build output directory: `dist`
   - Environment variables (Production):
     - `NODE_VERSION` = `22` (or rely on `.nvmrc`)
     - `SITE_URL` = the public URL, e.g. `https://hc-lany-web.pages.dev` or the club's domain (canonical URLs, RSS)
     - `SNAPSHOT_URL` = `<SITE_URL>/data/snapshot.json`
   - The Pages Function in `functions/` is picked up automatically; `wrangler.toml` holds its vars.
2. In the Pages project create a **deploy hook** (Settings → Builds → Deploy hooks). Its URL is a
   secret: do not commit it and do not paste it into logs or issues.
3. Deploy the **cron worker** with its own config:
   ```sh
   npx wrangler login
   npx wrangler secret put DEPLOY_HOOK_URL -c workers/cron/wrangler.toml   # paste the hook URL
   # optional: npx wrangler kv namespace create GATE  → paste the id into workers/cron/wrangler.toml
   npx wrangler deploy -c workers/cron/wrangler.toml
   ```
   Set `SITE_URL` in `workers/cron/wrangler.toml` to the real site URL first.
4. Check: `https://<worker>.workers.dev/` shows the gate decision as JSON (dry run).

### Secrets and environment variables

| Name | Where | Secret | Purpose |
| --- | --- | --- | --- |
| `DEPLOY_HOOK_URL` | cron worker (`wrangler secret put`) | **yes** | Pages deploy hook the gate calls. Without it the worker only logs (dry run). |
| `SITE_URL` | Pages env, cron worker vars, local shell | no | Public URL: canonical links, RSS, where the worker reads `/build.json`, `data:pull` source. |
| `SNAPSHOT_URL` | Pages env | no | Deployed `/data/snapshot.json`, the baseline of `data:update`. |
| `GAMESTATS_URL` | `wrangler.toml` vars | no | GameStats league URL (live endpoint, gate). |
| `GATE` | cron worker KV binding | no | Optional: debounce and daily snapshot backups. |
| `UPDATE_SOFT` | `build:cf` | no | `1` = GameStats errors are warnings, the build continues with the previous data. |
| `REFRESH_GAMES` | local shell | no | `1` = re-download all match pages, not only new ones. |

Local values for `wrangler dev` go to `.dev.vars` / `workers/cron/.dev.vars` – both are in
`.gitignore`. No token, hook URL or other secret belongs in the repository or in log output.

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
