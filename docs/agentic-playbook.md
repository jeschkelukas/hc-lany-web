# Agentic playbook: a club website built with AI coding agents

A reusable guide and prompt kit for building a website like this one, for **another amateur ice hockey club** (or any small sports club), with AI coding agents such as [Claude Code](https://docs.anthropic.com/en/docs/claude-code). HC Lány is the worked example throughout: what was asked, what was built, and what went wrong on the way.

**Short version:** a single brief that starts an agent on the whole job (identity proposal for approval, history research, reuse of the HC Lány data) is in [`prompts/new-club-brief.en.md`](prompts/new-club-brief.en.md) (Czech: [`prompts/new-club-brief.cs.md`](prompts/new-club-brief.cs.md)). This guide is the detailed version behind it.

The guide assumes one human owner (a player or club volunteer who maintains the site) and one or more agents doing the work. The owner makes the decisions, creates the accounts and approves anything public. The agents do everything else.

**Placeholders** used in the prompts. Replace them before pasting:

| Placeholder | Meaning | HC Lány value |
| --- | --- | --- |
| `<CLUB_NAME>` | Full club name as it appears on the site | HC Lány |
| `<CLUB_LEGAL_NAME>` | Registered name for the imprint and privacy page | Hokejový klub Lány, z.s. |
| `<LEAGUE_NAME>` | Current competition | BNB Cup 2. liga |
| `<LEAGUE_SOURCE_URL>` | Public page with the schedule, results, table and stats | `https://mini.gamestats.cz/i/bnb-cup` |
| `<OLD_SITE_URL>` | The club's current or previous website (content source) | `https://hclany.estranky.cz/` |
| `<DOMAIN>` | The new site's own domain (apex) | `hclany.cz` |
| `<REPO>` | GitHub repository `owner/name` | the repository this file lives in |
| `<PAGES_PROJECT>` | Cloudflare Pages project name (gives `<PAGES_PROJECT>.pages.dev`) | `hc-lany` |
| `<RINK>` | Home rink | Zimní stadion Rakovník |
| `<LANGS>` | Site languages, main one first | Czech (`/`), English (`/en/`) |
| `<PHOTO_FEED_URL>`, `<VIDEO_FEED_URL>` | Public feeds of the club's photo albums and videos | Rajče RSS, YouTube channel Atom feed |
| `<NOTES_DIR>` | Private folder for internal notes, never published | `notes/` (gitignored) |

Contents:

1. [What you get](#1-what-you-get)
2. [Prerequisites and accounts](#2-prerequisites-and-accounts)
3. [Phased plan with prompts](#3-phased-plan-with-prompts)
4. [Working with agents](#4-working-with-agents)
5. [Deployment runbook and pitfalls](#5-deployment-runbook-and-pitfalls)
6. [Checklist for a new club](#6-checklist-for-a-new-club)
7. [Adapting the HC Lány repository](#7-adapting-the-hc-lány-repository)

---

## 1. What you get

### Features

- **Home page match hub**: last result (or the game being played) as the headline, next game with countdown and both teams' form, the games after it, the table around your team, top scorers, latest news, photos and videos.
- **Live scores** on match day without rebuilding the site.
- **Current season** from the league's public pages: schedule and results, league table with recent form, scoring and goalie stats, match details (goal timeline, line-ups, match facts).
- **Past seasons** migrated from the old site and club archives: schedules, tables, scoring, final placements (with a placement chart), A/B teams and juniors kept apart.
- **Player profiles** for current and former players: career in the club season by season, game log, goalie stats, and a **career outside the club** from public hockey sources, every row with its source link.
- **News** (migrated articles and match reports parsed into game details), filters and RSS.
- **Club section**: history, committee, documents, meeting minutes, partners, contact.
- **Gallery**: migrated photo albums with a lightbox, plus links (not embeds) to external albums, videos and social media.
- **Self-announcing media**: new albums and videos from public feeds appear in the gallery with a short news item.
- **Two languages** with a switch that keeps you on the same page, `hreflang` and a sitemap.
- **Privacy page** and no cookies at all; cookieless Cloudflare Web Analytics.
- Light and dark theme, mobile first, accessible, built from a **design system** with tokens.

### Architecture in brief

```
cron-job.org (every 15 min) ──workflow_dispatch──▶ GitHub Actions "Update data"
GitHub schedule (hourly, backup) ─────────────────▶   gate → data:update (parsers + guards)
                                                      → media feeds (hourly) → commit data/ only on real change
every push to main ──Cloudflare Pages Git integration──▶ npm run build → static dist/ + Pages Function /api/live
browser on match day ──polls──▶ /api/live (cached 30 s at the edge) ──▶ league source
```

- **Astro**, static output, TypeScript, no UI framework; small vanilla-JS islands for the theme switch, menu, sortable tables, countdown, live score and photo viewer.
- **Data as JSON in git** (`data/`). Git history is the backup of every data state; the committed snapshot is the baseline for the guards.
- **Cloudflare Pages Git integration**: every push to `main` (code or data) builds and deploys. No deploy hook, no Cloudflare token on GitHub, no cron worker, no KV.
- **GitHub Actions** runs the data update. It is started every 15 minutes by **cron-job.org** through `workflow_dispatch`; an hourly GitHub `schedule` is only the backup because GitHub runs schedules best effort.
- **One Pages Function**, `/api/live`, reads the live game on match day. It must stay under the free plan's 10 ms CPU per request.
- **i18n**: main language at `/`, second language under `/en/` with translated section slugs; UI strings in typed dictionaries.
- **Design system**: brand book, `tokens.json` → generated CSS custom properties, components named the same in the design system and in `src/components/`.
- **Archive migration** from the old site: articles, seasons, documents, galleries, and an **old-site URL map** so nothing links back to the old site.
- **Player identities**: a strict merge policy with explicit `merge` / `separate` decisions in a data file.
- **Cloudflare Web Analytics**: no cookies, no consent banner, a short privacy page.

---

## 2. Prerequisites and accounts

### What the human creates or approves

| Account / step | Why | Notes |
| --- | --- | --- |
| **GitHub** account and repository | Code, data, Actions | A public repo gets free Actions minutes. Decide public or private before the first push. |
| **Cloudflare** account | Pages hosting, DNS, Web Analytics | Signing in with Google is fine. Free plan, no card needed. |
| **Domain registrar** access | Nameservers, DNSSEC | Only if the club has or buys `<DOMAIN>`. Find out who holds the registrar login early: it is often a former committee member. |
| **cron-job.org** account | Starts the data workflow on time | Free, e-mail sign-up. |
| **Fine-grained GitHub token** | Lets cron-job.org call `workflow_dispatch` | Only select repositories → `<REPO>`; Repository permissions → **Actions: Read and write**; nothing else. Expiry 1 year, with a calendar reminder. Paste it only into the cron-job.org job header. |
| GitHub repo settings | Workflow can commit data | Settings → Actions → General → Workflow permissions → **Read and write**. |
| Cloudflare GitHub app | Pages builds the repo | Authorize it for `<REPO>` only. |
| Club approval | Content, photos, player data | Ask the club committee before publishing player data, old documents and photos. |

### What an agent must never do

- **Never** type, read back, store or log **passwords, tokens or API keys**. Tokens go only where the human pastes them (cron-job.org, Cloudflare dashboard). Never into the repo, an issue, a commit message, a log line or the chat.
- **Never** solve or bypass **CAPTCHAs**, bot checks ("Just a moment…"), logins or rate limits. Stop and ask the human.
- **Never** click **OAuth grants**, account sign-ups, payment pages or "Authorize" buttons on the human's behalf.
- **Never publish without consent**: no new public repo, no first push, no deploy, no DNS change, no announcement unless the owner said so for that specific step.
- **Never** put personal data of players or officials into public files: no full birth dates, addresses, private phone numbers or e-mails (the club's public contact address is fine).
- **Never** force-push or rewrite history on a shared branch unless the owner asked for exactly that (see [section 5](#rewriting-history-later)).

Put these rules into every long-running prompt (the [ground rules block](#ground-rules-paste-into-every-prompt) below does that).

---

## 3. Phased plan with prompts

The order matters. Each phase leaves the repo building and committed. Phases 4 to 8 can run as parallel agents once phase 2 exists (see [section 4](#4-working-with-agents)).

| # | Phase | Output |
| --- | --- | --- |
| 0 | Gather inputs | Private brief folder with logo, photos, sample data, history text |
| 1 | Design system | Brand book, tokens, components, page templates |
| 2 | Scaffold and data contract | Astro project, data schema, pages from sample data |
| 3 | League data source | Parsers, guards, gate, snapshot, `/api/live` |
| 4 | Migrate the old site | Articles, galleries, documents, old-site URL map |
| 5 | Archive and placements | Past seasons, tables, placements, chart |
| 6 | Players and identities | Profiles, merge decisions, privacy |
| 7 | Outside careers | Confirmed external careers with sources |
| 8 | i18n | Second language under `/en/` |
| 9 | Automation | Workflow, cron-job.org, media feeds |
| 10 | Deployment | GitHub, Cloudflare Pages, domain, analytics |
| 11 | QA | Build, links, types, tests, a11y, visual checks |

### Phase 0: gather inputs (human, 1 to 2 hours)

Create a private folder outside any repo, e.g. `~/club-web-brief/`:

```
assets/logo/          the club crest as the best file you have (never redrawn)
assets/photos-*/      team photos, jerseys (home and away), the rink, events
assets/players/       portraits if the club has them
data/                 sample JSON: one season, one game detail, one player, the archive list
data/club.json        contacts, committee, partners, documents, colours
content/history.md    club history text
notes/                BRIEF.md, CHECKLIST.md, DECISIONS.md (agents add the rest)
```

Write down the club's reality, because the agents will otherwise assume a big professional club: where you play (one rink for the whole league means no home/away), period length, who keeps stats, which seasons are missing, what the club is proud of.

### Ground rules (paste into every prompt)

```text
Ground rules:
- Work in <REPO_DIR>. Commit after each logical step, English Conventional Commits
  (feat:, fix:, docs:, chore:), no Co-Authored-By line.
- Do not create a GitHub repo, push, deploy, change DNS or publish anything without my explicit
  consent for that step. Ask at the end.
- Never handle passwords, tokens or CAPTCHAs, and never click OAuth grants. If something needs
  them, stop that part, tell me exactly what to do, and continue with everything else.
- Internal notes (DECISIONS.md, migration report, needs-review lists, checklists) go to
  <NOTES_DIR>, which is gitignored and must never be committed.
- No personal data in public files: no full birth dates, addresses, private phones or e-mails.
- Keep texts of the club verbatim (fix obvious typos only); never invent facts, results or names.
- When you need a decision, ask, and meanwhile continue with work that does not depend on it.
  Record every decision you make yourself in <NOTES_DIR>/DECISIONS.md: what, why, how to change it.
- Be polite to every website: robots.txt respected, one request at a time, pauses between
  requests, cache responses locally, no login.
- `npm run build` must pass before every commit.
- The very last line of your final message is exactly `<PROJECT> DONE`, or
  `<PROJECT> BLOCKED: <reason>` if you cannot continue without me.
```

The final-line marker lets an orchestrating session (or a script watching the terminal) know when a background agent has finished.

### Phase 1: design system

HC Lány drew the design system first, as a Claude artifact, before any code. Two directions were drawn on a phone in light and dark mode; the club picked one ("Dres", jersey colours), and the full system was finished in that direction. The versioned copy lives in [`design-system/`](../design-system/README.md); the original brief is [`design-system/zadani-PROMPT.md`](../design-system/zadani-PROMPT.md) (in Czech).

```text
Create a complete design system for a brand-new website of the amateur ice hockey club
<CLUB_NAME>. We start from scratch: the old site (<OLD_SITE_URL>) is a content source, not a
visual reference. It should feel like a modern hockey club website, with the soul of a small
local club.

Inputs (use real data and names in every example, no lorem ipsum): the crest in assets/logo/,
photos in assets/photos-*, sample data in data/*.json, contacts and partners in data/club.json,
history in content/history.md.

Club facts: <one paragraph: town, founded, league, rink, period length, stats provider,
signature events>.

Brand:
- The crest is never redrawn; define usage rules only (clear space, minimum size, on light,
  dark and photo backgrounds). Partner logos (e.g. the municipality) are not club logos.
- Colours: the home jersey is the default (<HEX>, <HEX>); crest accents <HEX…>. Use red
  sparingly (LIVE, losses). Full scales plus semantic tokens: primary, accent, surface, text,
  border, success, warning, danger, live.
- Dark mode is a real theme, not inverted colours: based on the dark away jersey.
- Type: a condensed sports sans for headings, scores, jersey numbers and stats; a readable text
  face with full support for <LANGUAGE> diacritics; tabular figures. At most 2 web fonts.
- Tone: confident, sporty, proudly local, not corporate.

Trends to borrow (do not copy any club or league): full-width photo hero with a duotone into
club colours, a match centre (next game with countdown, last result, pulsing LIVE badge),
results ticker, player cards with a big jersey number, app-like tables (sticky header, our row
highlighted, sortable columns, form dots), a season switcher everywhere there is data, news grid,
gallery and video cards linking out, partner wall, strong footer. Mobile first: thumb-friendly,
tables readable at 360 px with a sticky first column. Motion respects prefers-reduced-motion.

Scope:
1. Foundations: tokens for light and dark, type scale, grid and breakpoints, spacing, radii,
   elevation, a hockey icon set (goal, assist, penalty, goalie, rink, calendar, video, photo,
   document), photo treatment (crops, overlays, duotone), motion.
2. Components with all states (default, hover, focus, active, disabled, loading, empty, error):
   header and navigation (desktop, mobile), footer, buttons, badges (LIVE, W/T/L, OT, SO,
   positions), match card (upcoming, live, played: win/draw/loss/OT/SO, postponed, exhibition),
   match hero (score, periods, date, rink), goal timeline, line-ups with G/A/PIM, goalie line
   ("3 GP · 3.80 GAA"), match fact panel, league table with form, scoring table, player card,
   roster row, player profile (career per season linking to that season's archive, game log),
   season switcher, news card, match report, gallery and video cards, document list, history
   timeline, partners, contact with map.
3. Page templates, mobile and desktop, light and dark: home, games, game detail, table, stats,
   roster, player, past seasons and a season detail, club, gallery, 404.

Technical constraints: Astro static site on Cloudflare Pages, data refreshed regularly. Tokens as
CSS custom properties (:root light, [data-theme="dark"] and prefers-color-scheme dark). Components
must translate to .astro components without heavy JS. WCAG AA contrast in both themes (watch
yellow on white), visible focus, semantic tables, alt texts. WebP/AVIF with srcset.

Output: first show 2–3 style directions, each as a home page and a game detail on a phone in
light and dark. After I pick one, finish the full system: foundations, components with a short
"when to use / when not" rule each, templates, exportable tokens and component names I can
carry into Astro.
```

Lessons:

- Ask for directions first; the club chooses faster from pictures than from words.
- Store the tokens as JSON with light/dark pairs and **generate** the CSS (`npm run tokens`). Never edit generated CSS.
- Write club decisions back into the brand book (HC Lány: result badges in dark mode keep white letters below AA contrast, by the club's explicit choice, documented as the one exception).
- Decide early that the site is a **website, not an app**: no bottom tab bar, a "Menu" button below ~900 px.

### Phase 2: scaffold and data contract

```text
<ground rules>

Build a new website for <CLUB_NAME> in <REPO_DIR> (git init locally).

Design: follow the design system in <BRIEF_DIR>/design-system/ (brand book, tokens.json,
components with README + preview). Convert tokens to CSS custom properties with a generator
script; rewrite components as .astro components using only token values. Theme switch:
System (default) / Light / Dark, stored in localStorage, no flash on load (inline script in
<head>). Mobile first; below 900 px a Menu button with a large list, above it full navigation.
Player portraits in cards use a duotone, full colour on hover/focus and on touch screens. A
player without a photo gets a subtle silhouette, never an empty coloured block; images have a
fixed aspect ratio and fade in.

Tech: Astro (output: "static", trailingSlash: "always"), TypeScript, Node 22 (.nvmrc), no UI
framework; interactivity as small vanilla-JS islands. Self-host the fonts (@fontsource). Images
through astro:assets (AVIF/WebP, srcset).

Data contract: all data as JSON in data/, pages generated from it at build time.
- data/<source>/snapshot.json: current season as written by the updater
  (schedule, results, standings, scoring, goalies, games, roster, players, updatedAt).
- data/manual/*.json: hand-edited data (exhibition games, penalties, match notes,
  table fixes, placements). Each file starts with a "_comment" explaining its format.
- data/seasons/<yyyy-yy>.json: one file per past season (competitions, teams, games,
  tables, scoring, roster).
- data/players/: identities.json (merge/separate decisions), external.json (outside careers).
- data/club/: contact, committee, partners, documents, minutes, history.
Write a schema (types + runtime validation) and load everything through src/lib/.

Pages (URLs in <MAIN_LANGUAGE> without diacritics): home, games (+ per season), game detail
/<game>/YYYY-MM-DD-<opponent>/, table (+ seasons), stats (+ seasons, goalies), roster, player
/<player>/<slug>/, past seasons, club (history, committee, documents, minutes, partners,
contact), gallery, news (+ article, RSS), privacy, 404.

Club reality: <one rink for the whole league → no home/away filters, show venue only for games
elsewhere>; periods are <N> minutes; competition names come from one function
(src/lib/competition.ts), never assembled in templates.

Add scripts/check-links.mjs (every internal href/src/srcset in dist/ resolves, #fragments exist)
and run it in `npm run build`. README in English, always matching the features.
Use the sample data in <BRIEF_DIR>/data until the real source is ported.
```

### Phase 3: port the league data source

HC Lány already had an older automation (a separate repo feeding widgets on the old site). Porting it kept years of hard-won parser rules. If you start without one, ask the agent to write the parsers against saved fixture pages first.

```text
<ground rules>

Port the data automation for the current season from <LEAGUE_SOURCE_URL> (public pages, no
login) into scripts/<source>/. <If an old automation exists: read <OLD_AUTOMATION_DIR>, do not
change it, it still feeds the current site.>

Parsers: schedule + results + live state, standings, team scoring, roster (id, number,
position, photo), match pages (periods, goals with assists, penalties, line-ups, goalies),
player pages (seasons, game log). Find columns by header names, never by position: the markup
changes. Save fixture HTML pages and write unit tests for each parser.

Guards (scripts/<source>/snapshot.mjs): within one season numbers never go down (games
played, goals, points, a finished score); if a fresh download is thinner than the committed
snapshot, keep the previous values and warn. A new season (different league label) starts fresh.

Gate (scripts/gate.mjs, pure rules in plan.mjs): a cheap check of the public schedule against
the committed snapshot. Full update only when a result is new or changed, a game was added,
moved or removed, a new season started, at a daily refresh (late corrections, rosters, player
pages), or when forced. Any error in the gate means "update".

Commit only on real change (scripts/data-changed.mjs): if nothing but updatedAt changed,
restore the committed snapshot so nothing is pushed and nothing is built.

Live: a Cloudflare Pages Function functions/api/live.ts returns the live game (score,
periods, goals) and is cached 30 s at the edge. The game page and home page poll it only on
match day (30 s while live, 2 min otherwise) and reload once the game is final. Free plan
budget is 10 ms CPU per request: no DOM parser, an indexOf-based lean schedule reader, no Intl
on the hot path; add a CPU benchmark against saved real pages (npm run bench:cpu).

Club specifics: periods are <N> minutes (convert a running clock to time within the period);
hand-entered extras in data/manual/ (penalties in club-first notation, match notes
{player, text}, exhibition games not in the league system); name order "Surname First" →
"First Surname" if the source uses it.

Everything must run locally without any account: npm run data:update, npm run data:gate,
npm run build && npm run preview, wrangler pages dev dist for the function.
No secrets: the source is public.
```

### Phase 4: migrate the old site

```text
<ground rules>

Migrate all content of <OLD_SITE_URL>, including historical pages, into this repo
(scripts/migrate/, re-runnable with npm run migrate, responses cached in .cache/).

- News and articles: text, date, images (into src/assets/news/), category, original URL in
  frontmatter (sourceUrl). Parse match reports ("Goals: A (B), C…", "Periods: 3:1, 3:2, 1:4",
  "Penalties: 3:0") into structured fields and attach them to the matching games by date and
  score.
- Club pages: history, committee (with photos), meeting minutes, documents (download every PDF
  into public/<documents>/ and link locally), partners (verify each partner URL, https),
  contact, useful links.
- Photo albums hosted on the old site: download all photos (club-owned) at a reasonable
  resolution into src/assets/gallery/, local gallery with a <dialog> lightbox (arrows, swipe,
  Esc; without JS the link opens the photo). Verify photo counts per album against the original
  (npm run gallery:check). External albums and videos: link with a thumbnail, never embed.
- Old-site URL map: data/old-site-map.json maps every old page and file to its new local URL.
  Rewrite every link in migrated content through it; drop links without a counterpart. The new
  site must never link to the old site, because it will be switched off. Add redirects for
  renamed sections in public/_redirects.
- Privacy: skip files that contain personal data (rosters with birth dates, presentations,
  minutes listing members' data). Keep a PRIVATE_FILES pattern list so a re-run never downloads
  them again; list a skipped minute without a link ("not published (personal data)"). Copy
  useful numbers from them (placements, records) into data/manual/ with the source.
- Everything you could not fetch or parse goes to <NOTES_DIR>/migration-report.md, grouped by
  type, with the old URL.
```

### Phase 5: archive and placements

```text
<ground rules>

Build the past seasons from the migrated archive pages (data/seasons/<yyyy-yy>.json):
schedule with results, league table, scoring, roster, training schedule where present. Keep
A/B teams and juniors as separate competitions. Seasons that were not played (e.g. a covid
season) stay as a visible gap.

Placements: every season shows "final/current Xth place of N" as the main fact, the
competition name (from src/lib/competition.ts), W–T–L, goals, points. Where no table exists,
use data/manual/placements.json ({season, team, competitionId, place, of, approx, source}).
Compute our row from the schedule when an old table lacks it (mark approx). Tolerate typos in
old tables (e.g. "132::64") and log every repair to the migration report. Add a placement chart
over all seasons with gaps for seasons not played.

Search every article, minute and season-review document for missing placements. List seasons
that are still unknown in <NOTES_DIR>/migration-report.md and in a short missing-data overview
I can send to club officials (see section 4).

When club officials supply private archives (spreadsheets, scans), keep the files in a
gitignored cache, put the data into data/manual/club-archive.json as patches applied on top of
data/seasons/ (so a re-migration keeps them), cite the source as text ("club archive"), never
as a link, and record every conflict and its resolution in DECISIONS.md. Resolve conflicts by
internal consistency (table × sum of games) and independent public sources.
```

### Phase 6: players and identities

```text
<ground rules>

Player profiles (/<player>/<slug>/) for every player, current and former: header with photo,
current season, career in <CLUB_NAME> season by season built from all archive scoring tables
(each season links to that season's archive page), game log, goalie games and GAA.

Identity rules (src/lib/identity.mjs):
- Merge across seasons by name, ignoring letter case and diacritics.
- "Jr."/"Sr." (ml./st.) are different people.
- Swapped first/last names, probable typos and nicknames are NEVER merged automatically:
  `npm run players` lists candidates; the decision goes to data/players/identities.json
  ({ "merge": [[…]], "separate": [[…]] }) only after I confirm it.
- Unclear cases go to <NOTES_DIR>/needs-review.json with the evidence.

Privacy: publish hockey data only (seasons, clubs, numbers, positions, stats). At most a birth
year, stick hand and height, and only when a public source lists it or I approve it. Never full
birth dates, addresses, phone numbers or e-mails. Birth data used only to verify a match is not
stored in public files.
```

Record each confirmation in `DECISIONS.md` with the date and the evidence (profile IDs, sources). HC Lány changed its mind twice about height on profiles; the log made each change cheap.

### Phase 7: outside careers

Run this as its own research agent: it is slow, web-heavy and independent of the code.

```text
<ground rules>

Research agent: find the hockey careers of our players outside <CLUB_NAME>. Sources, in this
order: hokej.cz (or the national federation site), EliteProspects, eurohockey.com, official
league sites (<LEAGUE_SITES>), amateur league stats (<AMATEUR_LEAGUES>).

Access:
- Check robots.txt of each site first. Where it disallows automated agents, do not fetch it
  with plain HTTP. Where a site blocks plain HTTP but is open to normal visitors, read it in my
  real browser (Claude in Chrome) at human pace, only after I allow it for that site.
- Never log in, never solve a CAPTCHA or bot check. If one appears, stop and ask me.
- At least 3 s between requests to one site (more if Crawl-delay says so); cache responses.

Matching:
- Confirmed only when the name matches AND region/club link AND the period/age fit.
- A team where at least 5 other players from our roster played in the same seasons confirms
  the name match for those players (a club "cluster").
- Everything weaker goes to <NOTES_DIR>/external-needs-review.json with source links, for me to
  confirm. Common names need extra evidence.

Output: data/players/external.json, per row season, club, league, GP/G/A/PTS/PIM (goalies
GAA/SV% if given) and `sources` (all pages that confirm the row). Optional team honours with
sources. Club logos for these rows in data/players/club-logos.json with the logo's source page.
Write the research log (sources, availability, method, per-player result) to
<NOTES_DIR>/external-research.md. Publish only confirmed rows, always with source links.
```

Lessons from HC Lány:

- EliteProspects returned 403 to plain HTTP; its public profiles worked in a normal browser session. Two other sites disallowed AI crawlers in `robots.txt`; they were skipped until the owner explicitly allowed reading them in a real browser.
- League codes on aggregator sites can be misread as stats (a "2" that was a competition code, not games played). Ask the agent to spot-check rows against the source page.
- The owner confirmed several identities by hand (a former NHL player with a namesake, a junior with one public profile). Each went into `DECISIONS.md`.

### Phase 8: i18n

Do this after the content is stable, as HC Lány did.

```text
<ground rules>

Add a <SECOND_LANGUAGE> version: <MAIN_LANGUAGE> stays at /, <SECOND_LANGUAGE> under /en/ with
translated section slugs (/en/games/, /en/standings/, /en/stats/, /en/roster/, /en/news/,
/en/gallery/, /en/club/, /en/past-seasons/); item slugs (game, player, article, season) are the
same in both languages so the switch always finds the counterpart.

- Astro i18n routing; English routes are generated thin twins of the main pages
  (npm run i18n:routes) rendering the same components. Middleware sets the locale
  (AsyncLocalStorage) and rewrites internal links on English pages.
- All UI strings in src/i18n/<lang>.ts; the second dictionary is type-checked against the first,
  so a missing key fails `astro check`. Data strings (venues, stages, positions, album titles)
  go through tx() with src/i18n/data-en.ts. I18N_MISSES=1 npm run build lists untranslated
  strings into <NOTES_DIR>.
- Names of teams, players and competitions are never translated (decide and record it).
- Dates and numbers by locale; hockey abbreviations GP, W, OTW, T, OTL, L, PTS, G, A, GAA.
- Translate static pages and migrated articles (src/content/news-en/, same file name). An
  article without a translation shows the original text with "Available in <MAIN_LANGUAGE>
  only" and the right lang attribute. Automatic news items are written in both languages.
- Switch: flag + code in the header (in the menu on mobile), aria-label per language,
  hreflang; it leads to the same page and remembers the choice; only the home page follows the
  remembered choice, and only for visitors arriving from outside.
- <html lang>, canonical, hreflang (+ x-default), sitemap.xml with alternates, robots.txt, all
  from SITE_URL.
```

Machine-translated articles were only spot-checked at HC Lány; plan a human pass, especially for hockey slang in match reports.

### Phase 9: automation

```text
<ground rules>

Automation with GitHub Actions + Cloudflare Pages Git integration (no Cloudflare cron, no KV, no
deploy hook, no secrets in the repo):

.github/workflows/update.yml "Update data":
- on: workflow_dispatch (inputs force, refresh_games) and schedule "40 * * * *" as a backup.
  The regular 15-minute runs are started by cron-job.org (I set it up; document the exact
  request in README).
- permissions: contents: write, actions: write. concurrency: group data, cancel-in-progress
  false (runs queue, never kill an update).
- Steps: checkout, setup-node from .nvmrc, gate → (only if needed) npm ci + data:update →
  media feeds once an hour → commit only on real change as github-actions[bot] with
  "chore(data): update <UTC time>", then git pull --rebase && git push.
- A keepalive job re-enables the workflow (GitHub disables schedules after 60 days without
  repository activity).

Media feeds (scripts/media/): read <PHOTO_FEED_URL> and <VIDEO_FEED_URL> (public RSS/Atom, no
API keys) once an hour. A new album/video → entry in data/gallery/*.json + a short news item in
every language ("New photos: <album>", one item per upload day for videos). Idempotent: handled
items in data/gallery/feeds.json, the first run only records what exists. Manual hiding via
data/manual/media-hidden.json. A feed error only warns.

Document in README and docs/architecture.md: the flow, the gate, the guards, expected usage
against free limits, and every environment variable.
```

### Phase 10: deployment

The agent prepares; the human clicks. Follow the [runbook in section 5](#5-deployment-runbook-and-pitfalls). A good prompt for this phase:

```text
<ground rules>

Write <NOTES_DIR>/DEPLOY.md: a step-by-step runbook for me (I have no Cloudflare account yet):
GitHub repo and settings, cron-job.org job with a fine-grained token, Cloudflare Pages via Git
integration, custom domain, DNS and security settings, Web Analytics, checks after the first
deploy, free-plan limits with our estimated usage, and a troubleshooting table. Exact click
paths and values; mark every step I must do myself. Then wait for me.
```

### Phase 11: QA

```text
<ground rules>

Verify the whole site and fix what is broken:
1. npm run build (includes the internal link check), npm run check (astro check), TypeScript
   without errors, unit tests (parsers, guards, gate, identity rules, i18n routes).
2. Accessibility: run axe on the key pages in both themes and both languages; zero serious or
   critical violations. Visible focus, keyboard-only navigation of menu, switches, tables and
   lightbox, alt texts, semantic tables, WCAG AA contrast from the tokens.
3. Visual check in a real browser (Claude in Chrome) against `npm run preview`: home, games,
   game detail, table, stats, roster, player, past season, club, gallery, news, 404 – at 375 px
   and on desktop, light and dark, both languages. The page must never scroll sideways.
4. npm run links:external for external links (report, do not auto-delete).
5. Go through <NOTES_DIR>/CHECKLIST.md: for every item check the real state in code and in the
   running site (not from memory) and mark it ✅ done / ⚠️ partial (what is missing) /
   ❌ impossible (why).
```

Keep a `CHECKLIST.md` of **every** requirement the owner gave, appended as new ones arrive. Requirements given over two days of chat get lost otherwise; the checklist pass catches them.

---

## 4. Working with agents

### Parallel agents

- **One agent per independent area.** HC Lány ran, at various times, separate agents for: outside-career research, the club archive import, placements research, a TypeScript migration, unit tests, an accessibility pass, documentation, and the data bot (the workflow itself also commits).
- **Never share a working tree between concurrent agents.** Give each its own git worktree or a fresh clone:
  ```sh
  git fetch origin
  git worktree add ../site-<topic> -b <topic> origin/main
  # or, when worktrees are not possible:
  git clone git@github.com:<REPO>.git /tmp/site-<topic>
  ```
- **`git pull --rebase` before every push.** The data bot commits to `main` every time the data change, so a plain push is often rejected. Rebase, rerun the build if the rebase touched your files, push.
- Background agents should report completion with a fixed final line (`<PROJECT> DONE` / `BLOCKED: …`) so you can watch for it.
- Avoid two agents rewriting the same generated files (e.g. a migration re-run while another agent edits `data/seasons/`). Assign generated outputs to one owner.
- Re-runnable scripts beat one-off edits: a manual correction belongs in `data/manual/` and is applied by code, so the next migration or update keeps it.

### Commits

- English **Conventional Commits** (`feat(players): …`, `fix(ui): …`, `docs: …`, `chore(data): …` for the bot).
- No `Co-Authored-By` lines if the owner does not want them. Set the commit author before the first public push (a GitHub noreply address keeps private e-mails out of history).
- Small, logical commits; the build passes on each.

### Internal notes stay private

Keep these in `<NOTES_DIR>` (gitignored, a real directory, not a symlink) or entirely outside the repo:

| File | Purpose |
| --- | --- |
| `BRIEF.md` | The main build prompt |
| `CHECKLIST.md` | Every requirement, ticked in the QA pass |
| `DECISIONS.md` | What / why / how to change, for each decision and each identity confirmation |
| `migration-report.md` | Everything not fetched, parsed or matched |
| `needs-review.json`, `external-needs-review.json` | Uncertain player matches with evidence |
| `external-research.md` | Sources, availability, method, per-player findings |
| `DEPLOY.md` | Deployment runbook for the owner |

Uncertain identity matches about real people must never become public. If notes were ever committed, remove them from history before the repository goes public (see [Rewriting history later](#rewriting-history-later)).

### Missing-data overview for club officials

Ask an agent for a short, shareable document (no private data) that lists what the archive still lacks, so club officials can help: seasons without a final placement, seasons without scoring, games without scores, players without photos, documents not found, partners without logos. Each item with what is known and what would close the gap. At HC Lány the chairman answered with a private archive that filled two whole seasons and fixed several results.

### Long runs

- Keep the laptop awake: `caffeinate -dims` in a separate terminal (or `caffeinate -i -w <pid>` tied to the agent's process), on power, lid open.
- Give the agent everything up front (inputs, rules, decisions it may make alone) and let it ask only for true blockers. Decisions it takes alone go to `DECISIONS.md` for review in the morning.
- Expect the first full build with 1,000+ photos to take minutes; keep a fast iteration path (`npm run dev`, single-page checks).

---

## 5. Deployment runbook and pitfalls

### Runbook

1. **GitHub**: create the repository (public or private), push `main`. Settings → Actions → General → Workflow permissions → **Read and write**. Do not protect `main` against `github-actions[bot]`. Run **Actions → Update data → Run workflow** with `force` once.
2. **cron-job.org**: create a job:
   - URL `https://api.github.com/repos/<REPO>/actions/workflows/update.yml/dispatches`, method **POST**, body `{"ref":"main"}`;
   - headers `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, `Content-Type: application/json`, `Authorization: Bearer <fine-grained token>`;
   - schedule every 15 minutes (e.g. :00, :15, :30, :45). A test run returns `204 No Content` and a new run appears in Actions.
3. **Cloudflare Pages**: Workers & Pages → Create → Pages → **Connect to Git** → `<REPO>`. Production branch `main`, build command `npm run build`, output `dist`, env vars `NODE_VERSION=22` and `SITE_URL=https://<DOMAIN>` (or the `pages.dev` address until the domain is live).
4. **First deploy checks**: home, a game, a player, `/en/`, `/sitemap.xml` and `/robots.txt` (URLs use `SITE_URL`), `/api/live` returns JSON, old URLs redirect, Functions tab lists `/api/live`.
5. **Domain**: add the zone `<DOMAIN>` to Cloudflare, clean up imported records, switch nameservers at the registrar (DNSSEC first, see below), add `<DOMAIN>` as a custom domain of the Pages project, then set up `www`.
6. **Edge settings**: redirect `www.<DOMAIN>` → `https://<DOMAIN>` (Rules → Redirect Rules; `www` needs a proxied DNS record), SSL/TLS → Edge Certificates → **Always Use HTTPS** on, **Minimum TLS 1.2**; **HSTS only after** HTTPS works on apex and `www`.
7. **noindex for previews**: in `public/_headers` send `X-Robots-Tag: noindex` for `https://<PAGES_PROJECT>.pages.dev/*` and `https://:deployment.<PAGES_PROJECT>.pages.dev/*`, so only `<DOMAIN>` is indexed.
8. **Web Analytics**: enable Cloudflare Web Analytics for the Pages project. Publish the privacy page.
9. **After the first match day**: check Functions → Metrics → CPU time of `/api/live` (must stay well under 10 ms).

### Pitfalls we hit

**An accessibility failure that comes and goes is a real bug.** The axe check failed now and then on the roster in the dark theme: the jersey number (blue, drawn for the yellow-tinted photo) sat on the plain dark placeholder while a lazy photo was still loading, and the check ran in the middle of the photo's fade-in. Two fixes: the number now waits for its photo, and `scripts/a11y.mjs` waits for `networkidle` (not just `load`) and for transitions before running axe.

**Logos that appear late.** The built assets were already cached for a year on Cloudflare, yet the club logos came in late: every crest size had its own file (the HC Lány logo three times on the home page) and all of them loaded lazily with the fade-in. One file per logo for every size and eager loading made the site visibly faster. Files without a hash in their name (favicon, touch icon, documents) got a day of cache with `stale-while-revalidate`.

**The same photo twice in an article.** Articles had a `cover` that the text showed again (a poster on top, a team photo at the end). The article page now leaves the cover out when the text already shows it; when the copy is at the end of the text, keep the cover, move the photo's description to `coverAlt` and drop the copy.

**`wrangler.toml` for Pages is not a Workers config.** Cloudflare Pages does not support `observability` (and some other Workers keys) in `wrangler.toml`. An unsupported key fails the build, and the live site silently stays on the last good deploy. Keep `wrangler.toml` minimal (`name`, `pages_build_output_dir`, `compatibility_date`, `[vars]`) and check the build log after changing it. Function logs and metrics are in the dashboard anyway.

**Zone onboarding imports the registrar's parking records.** When you add a domain to Cloudflare, it scans the existing DNS and imports the registrar's parking A/AAAA/CNAME records (and sometimes mail records you do not use). Delete them, or the custom domain setup conflicts with them and visitors may see the parking page.

**Nameserver change with DNSSEC on.** Turn **DNSSEC off at the registrar first**, wait until the DS record is gone, then change the nameservers, then enable DNSSEC in Cloudflare and add its DS record at the registrar. At WEDOS the nameserver change stayed **blocked until the DNSSEC removal request was processed**, which took hours, even after the DS record had already disappeared from the registry. Plan the switch for a quiet day, not before a match.

**Redirects and HTTPS order.** `www` → apex via a Redirect Rule (needs a proxied `www` record), Always Use HTTPS, Minimum TLS 1.2. Turn on HSTS only after HTTPS is verified on every hostname: HSTS is cached by browsers and hard to undo.

**The GitHub schedule is best effort.** Scheduled runs start 5–20 minutes late or are skipped at busy times, and GitHub disables schedules after 60 days without repository activity. Hence cron-job.org for the regular trigger, the hourly schedule as a backup, and the keepalive job.

**First push and first build are big.** Migrated photos and PDFs made the first push about 140 MB, and the first Pages build with 1,000+ photos took 5–15 minutes against a 20-minute limit. If it gets close, pre-shrink originals (e.g. 1600 px) or generate fewer widths.

#### Rewriting history later

Removing a committed file from history (notes, a PDF with birth dates) needs `git filter-repo` and a **force push**. While the data workflow runs it will push on top of the old history or reject your push. Do it in this order:

1. Pause the cron-job.org job and disable the workflow (Actions → Update data → Disable workflow).
2. Make a backup bundle (`git bundle create ../backup.bundle --all`) and keep it outside the repo.
3. Rewrite (`git filter-repo --invert-paths --path <file>` or `--mailmap` for authors), force-push `main`.
4. Re-clone every working copy and worktree (old clones would push the old history back).
5. Re-enable the workflow and the cron job. Cloudflare rebuilds from the new `main`.
6. Delete the bundle once you are sure; it contains the removed data.

**Analytics without a cookie banner.** Cloudflare Web Analytics uses no cookies and does not track individuals, so no consent banner is needed. A short privacy page is enough: who runs the site, no cookies, aggregate analytics, hosting on Cloudflare, what player data is shown and from where, links instead of embeds, visitors' rights and a contact. See `data/club/soukromi.en.md` for HC Lány's text.

### Free plans and expected usage (HC Lány)

| Service | Free limit | Usage |
| --- | --- | --- |
| GitHub Actions (public repo) | unlimited minutes | ~96 runs a day; quiet run ~20 s, full update 1–2 min |
| Cloudflare Pages builds | 500 a month, 20 min each | 15–40 a month (results, corrections, media, code) |
| Pages Functions | 100,000 requests a day, 10 ms CPU each | a few hundred per match day, 0.1–5.5 ms CPU |
| cron-job.org | free | 96 calls a day |

---

## 6. Checklist for a new club

Inputs and accounts

- [ ] Crest file, home/away jersey photos, team photo, rink photo, portraits
- [ ] Club facts: league, rink, period length, stats provider, history, signature events
- [ ] Club approval for publishing photos, documents and player data
- [ ] GitHub account and repository (public/private decided)
- [ ] Cloudflare account; registrar access for `<DOMAIN>`; cron-job.org account
- [ ] Private `<NOTES_DIR>` with `BRIEF.md`, `CHECKLIST.md`, `DECISIONS.md`

Build

- [ ] Design system: directions shown, one chosen, tokens for light and dark, brand book
- [ ] Scaffold, data contract, link checker in the build
- [ ] League parsers with fixtures and tests, guards, gate, commit-only-on-change
- [ ] `/api/live` under the 10 ms CPU budget (benchmark)
- [ ] Old site migrated: articles, reports parsed into games, club pages, documents, galleries (counts verified)
- [ ] Old-site URL map; no link to the old site anywhere in `dist/`
- [ ] Private files excluded (birth dates, member data)
- [ ] Past seasons, placements (manual file with sources), placement chart
- [ ] Player profiles, identity decisions confirmed by the owner, needs-review list cleared or parked
- [ ] Outside careers: confirmed rows only, sources per row, research log
- [ ] Second language, typed dictionaries, hreflang, sitemap
- [ ] Privacy page in every language
- [ ] Workflow, media feeds, keepalive; README and architecture docs current

QA

- [ ] `npm run build`, `astro check`, TypeScript, unit tests green
- [ ] axe: no serious/critical issues; keyboard and focus checked
- [ ] Visual check at 375 px and desktop, light and dark, both languages; no sideways scroll
- [ ] External links checked; partner links verified
- [ ] `CHECKLIST.md` pass with ✅/⚠️/❌ for every item

Launch

- [ ] Repo pushed, workflow permissions, manual forced run succeeded
- [ ] cron-job.org job returns 204; token expiry in the calendar
- [ ] Pages project builds; `SITE_URL` set; `/api/live` answers
- [ ] Domain: parking records deleted, DNSSEC off before NS change, custom domain active
- [ ] `www` → apex redirect, Always Use HTTPS, TLS 1.2, then HSTS
- [ ] `pages.dev` noindex; Web Analytics on; sitemap submitted to search engines
- [ ] Old site links to the new one; old automation switched off after the cut-over
- [ ] Missing-data overview sent to club officials

---

## 7. Adapting the HC Lány repository

Forking this repository is the fastest start if your league uses the same stats provider (GameStats). Otherwise reuse the structure and replace `scripts/gamestats/`. Code is MIT; the **content is not**: remove every HC Lány text, photo, logo, document and data file (see the License section of the [README](../README.md)).

| What | Where | Replace with |
| --- | --- | --- |
| Site URL | `astro.config.mjs` (`site`), Pages env `SITE_URL` | `https://<DOMAIN>` |
| Pages project, league URL | `wrangler.toml` (`name`, `[vars] GAMESTATS_URL`) | `<PAGES_PROJECT>`, `<LEAGUE_SOURCE_URL>` |
| noindex hosts | `public/_headers` | your `pages.dev` hosts |
| Old URL redirects | `public/_redirects` | empty, then your own |
| Workflow | `.github/workflows/update.yml` (comments, schedule, PHM step) | your sources; drop steps you do not need |
| Data parsers | `scripts/gamestats/` (period length in `clock.mjs`, kick-off time zone in `plan.mjs`) | your provider and rules |
| Media feeds | `scripts/media/` | `<PHOTO_FEED_URL>`, `<VIDEO_FEED_URL>` |
| Outside-league stats | `scripts/phm/`, `data/players/phm.json` | your amateur league, or delete |
| Migration | `scripts/migrate/`, `scripts/old-site-map.mjs`, `scripts/fix-links.mjs` | rewrite the crawler for `<OLD_SITE_URL>` |
| Club data | `data/club/*` (contact, committee, partners, documents, minutes, history, privacy page) | your club |
| Hand-edited data | `data/manual/*` (season draw, exhibitions, match extras, placements, table fixes, club archive, hidden media, external link fixes) | empty files with the same `_comment` headers |
| Current season | `data/gamestats/snapshot.json`, `src/assets/gamestats/` | delete; the first update writes them |
| Past seasons | `data/seasons/*` | your migrated seasons |
| Players | `data/players/*` (identities, external careers, club logos, PHM mapping), `src/assets/clubs/`, `src/assets/hraci/` | empty `identities.json`, your research |
| Gallery and news | `data/gallery/*`, `src/assets/gallery/`, `src/content/news/`, `src/content/news-en/`, `src/assets/news/` | your content |
| Documents | `public/dokumenty/` | your documents |
| Competition names | `src/lib/competition.ts` | your leagues by season |
| Navigation, external links, hero animation switch | `src/lib/nav.ts` (`LINKS`, `HERO_FLUTTER`) | your social and media links |
| UI texts | `src/i18n/cs.ts`, `src/i18n/en.ts`, `src/i18n/data-en.ts`, slugs in `src/i18n/routes.ts` | your club name and wording; other languages if needed |
| Design tokens | `design-system/tokens.json` → `npm run tokens` | your colours and fonts (`@fontsource` packages in `package.json`) |
| Brand book, components | `design-system/` | your design system |
| Logos and icons | `src/assets/brand/`, `public/favicon*.png`, `public/apple-touch-icon.png` | your crest |
| Home page photos | `src/assets/photos/`, flag mask in `src/pages/index.astro` | your photos (or `HERO_FLUTTER = false`) |
| README, docs, license | `README.md`, `docs/`, `LICENSE` | your project; keep the MIT notice for reused code |

Then search for leftovers before the first deploy:

```sh
grep -rniIE "lány|lany|rakovník|estranky|rajce|lomberaci|gamestats" . \
  --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=dist --exclude-dir=.astro
```
