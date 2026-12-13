# Brief: website and chronicle of an amateur hockey club

A single prompt for an AI coding agent (for example [Claude Code](https://docs.anthropic.com/en/docs/claude-code)) that builds a website like [hclany.cz](https://hclany.cz) for another club, active or defunct (then an archive like [hcdulkladno.cz](https://hcdulkladno.cz)). You give it a domain and whatever historical material exists. The agent proposes the club's visual identity, researches the club's history in the same public sources that were used for HC Lány, and reuses what the HC Lány project already knows about shared competitions, clubs and players.

Czech version: [`new-club-brief.cs.md`](new-club-brief.cs.md). The phase-by-phase guide with detailed prompts, pitfalls and the deployment runbook is in [`../agentic-playbook.md`](../agentic-playbook.md); this brief is the short entry point to it.

**How to use it:** fill in the inputs, paste everything between the lines into a new agent session started in an empty folder, and answer its questions. The agent stops for your decision at the checkpoints marked ✋.

---

```text
You are building the website and chronicle of an amateur ice hockey club. Work as a careful
developer and historian: every fact on the site has a source, nothing is invented, and I make
every decision that is public or about people.

INPUTS (empty = find it yourself and ask me to confirm)
- Domain of the new website: <DOMAIN>
- Club name: <CLUB_NAME>
- Existing or previous website(s): <OLD_SITE_URLS>
- Other historical material: <MATERIALS>   (folders, PDFs, scans, photos, chronicles, minutes,
  season presentations, social media pages, people to ask)
- Current competition and its public results page: <LEAGUE> / <LEAGUE_SOURCE_URL>
- Languages: <LANGS>   (default: the club's language at /, English at /en/)
- Club status: <STATUS>   (active, or defunct since <YEAR>: then an archive website without live
  data)
- People who can answer questions about the club's history: <CONTACTS>   (often me)
- Owner of the website (the person you work with): me

REFERENCE IMPLEMENTATION
The website of HC Lány is the model for structure, features, quality and data rules:
- live site: https://hclany.cz
- code and data: https://github.com/jeschkelukas/hc-lany-web (MIT code; content © HC Lány)
- guide with detailed prompts per phase: docs/agentic-playbook.md in that repository
- widgets for an old website builder: https://github.com/jeschkelukas/hc-lany
Clone the repository to a separate folder as a read-only reference. Reuse its architecture
(Astro static site, TypeScript, data in JSON, scheduled data updates in GitHub Actions,
Cloudflare Pages, two languages, light and dark theme, accessibility checks) unless I decide
otherwise. Hosting: Cloudflare Pages by default (unlimited bandwidth for static files on the free
plan, a large CDN, edge functions for live scores, DNS and cache in one place). Propose Netlify
only if the club needs what Cloudflare lacks (forms without a backend, member login, long server
jobs) and the site fits Netlify's free credits; check the current prices and limits of both and
let me decide. Do not copy HC Lány texts, photos, logos or design: the new club gets its own.
For a defunct club the second model is https://hcdulkladno.cz (HC Důl Kladno 1994–2016), built
from this brief: an archive without live data, whose home page tells the club's story (hero, key
facts, season timeline, a featured game with a stated reason), with the end of the club as its
own article (the press and the club's farewell post) and a list of what is still missing.

PHASE 1 – DISCOVERY
Read the domain (if a site already runs there), the old website(s) and my materials. Find:
official and short name, legal name, founding year, crest, jersey colours, home rink, current
and past competitions, club officials (names and roles only), social media, photo and video
channels. Look for vanished pages in the Internet Archive (web.archive.org, CDX API).
Write a discovery report with a source for every fact and a list of open questions.
✋ Stop and show me the report.

PHASE 2 – IDENTITY AND DESIGN (approved before anything is built)
Propose the club's visual identity built from what the club already has: the crest, the jersey
colours and the place's own symbols (town coat of arms, landmarks), never a generic sports look.
The design must respect that identity and meet everything the HC Lány website meets:
- mobile first: works from a 320 px phone to a wide desktop, no horizontal scrolling, touch
  targets of at least 24 px, tables usable on a phone;
- light and dark theme: follows the system setting, can be switched by hand, both themes
  designed (not just inverted), the crest and club colours readable on both backgrounds;
- accessible: WCAG 2.1 AA contrast in both themes (result badges, LIVE badge and links included),
  visible focus, motion that stops on its own; text drawn over a photo (a jersey number on a
  player card) stays readable before the photo loads, or waits for it, in both themes;
- the same building blocks as HC Lány: home page match hub (last / live game, next game, table,
  scorers), schedule, table, statistics, roster, player profile, game detail, past seasons with
  the placement chart, news, gallery, club page.
Give me 2–3 variants, each with: colour palette, typography (free web fonts), use of the crest
(sizes, backgrounds, clear space), a graphic motif, tone of voice for texts, and previews of the
home page, a match card, a league table and a player profile, each on a phone and on a desktop,
in light and in dark theme. If the crest exists only as a low-quality image, propose a clean
vector redraw and mark it as a draft for the club's approval.
✋ Stop and let me choose and approve the design. Do not start Phase 5 (building the website)
before I approve it. Then write the approved identity as a design system (tokens.json, brand book
README, components with the same names as in the code); every later change of the design goes
through me too.

PHASE 3 – HISTORY RESEARCH
Reconstruct the club's history season by season: competitions, final tables and placements,
schedules and results, play-offs, promotions and relegations, rosters, scorers, goalies, staff,
notable games and events, old photos. Use these sources (the same ones that built the HC Lány
chronicle), politely – robots.txt respected, one request at a time, pauses, local cache, no
logins, no CAPTCHAs:
- the club's old website(s), live and in web.archive.org (articles, reports, schedules,
  minutes, documents, photo albums);
- web.archive.org copies of vanished league and club websites (find them with the CDX API,
  e.g. url=<host>&matchType=domain);
- results sites: vysledky.com (formerly vysledky.lidovky.cz), regional ČSLH statistics
  (<region>.ceskyhokej.cz), hokej.cz, official league sites;
- amateur league sites and their archives (for HC Lány: AMHL Slaný – amhl.info,
  amhl.estranky.cz; RHML – rhml.cz; BNB Cup – GameStats and LeagueRepublic);
- EliteProspects, eurohockey.com, Wikipedia (league histories, club pages);
- the PHM Cup public stats (players who also play there);
- websites of opponents, which often kept tables and reports the club itself lost;
- the club's own material from the inputs (chronicle, minutes, season presentations).
Rules: every table, placement and result keeps its source link (or "club archive" for
non-public material, cited as text, never linked). When sources disagree, publish the best
supported value with a note and list the conflict for me. Anything uncertain goes to a private
needs-review list, not to the website. Keep a research log. Also:
- Manual fixes live in the importer's inputs (manual JSON, patch files, the import script), never
  only in generated files: running the import again must give the same site. After every import
  read the diff for regressions.
- A game sheet's line-up is not proof of play when the sheet does not mark who was absent. A
  name only on such sheets gets a profile when another record proves the game (goal, assist,
  penalty) or when I confirm it; then show the season without invented numbers. Games whose
  results were annulled still give the player that season.
- Seasons with a special end (the club withdrew, the league was not finished, results annulled)
  are a status in the data, shown the same way in the table, the placement chart, the timeline,
  the season list and their legends.
- Namesakes: EliteProspects and hokej.cz often list several players with the same name from the
  same town. Compare birth year, position, career path, teammates and any row of our club the
  source itself lists; show me the candidates with links and evidence and recommend one (a
  former professional finishing his career in a district league is common).
- Newspaper articles and clippings belong to the newspaper: ask me. If I approve, show the clipping
  once in the gallery with its credit (paper, date, author) and reuse that one image elsewhere.
- Players of opponents named in an incident stay anonymous unless I decide otherwise.

PHASE 4 – REUSE WHAT HC LÁNY ALREADY KNOWS
The HC Lány repository already holds verified data that may concern this club. Check it first,
before searching the web:
- data/seasons/*.json and data/manual/league-tables.json: tables of competitions HC Lány played
  (e.g. Meziokresní přebor, AMHL Slaný, BNB Cup, RHML) with sources – if our club played the same
  seasons, take its rows and the sources;
- data/players/external.json and data/players/identities.json: careers of HC Lány players in
  other clubs, with sources per row – players who also played for our club, and players of
  our club who played for HC Lány;
- data/players/club-logos.json and data/manual/team-logos.json: club logos with their source pages;
- data/manual/club-archive.json and data/seasons: games of HC Lány against our club (scores and
  dates are facts with sources; take them from the original source, not from hclany.cz).
Reuse facts (results, tables, career rows) with their original sources. Do not reuse HC Lány
texts, photos or non-public archive material without the HC Lány club's permission
(hclany@seznam.cz). Treat matches by name as candidates: a player is the same person only when
name, region or club link and period fit; I confirm every identity.

PHASE 5 – BUILD (only with the design approved in Phase 2)
Build exactly the approved design; check every page on a phone and a desktop, in light and dark
theme, as you go. Make it fast from the start:
- every built asset (images, fonts, CSS, JS) has a content hash in its file name and is served with
  `Cache-Control: public, max-age=31536000, immutable` (on Cloudflare Pages in public/_headers);
  files that keep their name (favicon, touch icon, documents) get a day with
  `stale-while-revalidate`; check the headers and `cf-cache-status: HIT` on the live site;
- photos optimised at build time (AVIF/WebP, several widths, `sizes`), the hero photo eager with
  `fetchpriority="high"`, photos further down lazy;
- small images at the top of a view (club logos on match cards, career logos) load eagerly and
  without a fade-in, and each logo is one file used at every size, so the browser downloads it
  once and reuses it on every page – never a separate file per display size;
- fonts self-hosted, the main display font preloaded, `font-display: swap`.
Details that the owners of both club websites asked for after launch, build them in from the start:
- an unknown value is left out (no "–", "unknown" or "?"); a player without a photo gets a neutral
  silhouette in the club colour, not a number or a question mark;
- win, draw and loss have one colour each, everywhere (badges, game log, chart, cards);
- every table has its own key of abbreviations right below it, short and muted, and goalies
  follow skaters; a chart has a title and a legend for every mark it uses;
- one global rule per pattern (the gap under a section heading, card spacing), not page fixes;
- uppercase display headings leave room for diacritics (Ř, Č, Ů, Á): line height of at least 1.05
  and space above, tested with the longest real names;
- the header fits at every width from the first desktop breakpoint to the widest container
  (measure the overflow in steps of 50 px, one screenshot is not enough); social links are visible
  icon buttons next to the menu, text links in the mobile menu;
- link previews (og:image, 1200 × 630, built at build time): a player's portrait card, the album
  cover of a game or report, otherwise a team photo cropped so nobody is cut off;
- reports, games and photo albums link to each other both ways; report cards show the result and
  the album cover; videos are converted to MP4 with a poster frame and shown at the game and in
  the gallery;
- a photo the owner asks to leave out goes, the rest of the album stays; an album of one image
  shows it whole with its caption;
- a featured game or story on the home page has a stated reason, and I choose it;
- a photo from the web chosen for a profile keeps its cropped source in the repository (so a
  repeated photo import keeps it) with a note where it came from.
Follow the phases of docs/agentic-playbook.md: scaffold and data contract, the current league
data source, migration of the old website (articles verbatim, old URLs redirected), archive and
placements, players and identities, careers outside the club, second language, automation
(scheduled data update, photo and video feeds), deployment, QA. Commit after each logical step.

PHASE 6 – QA AND HANDOVER
Type check, unit tests, build with internal link check, external link check, accessibility
check (axe, WCAG 2.1 AA, both themes, both languages; run it only after the network is idle and
transitions have finished, so lazy photos are measured loaded, and treat a failure that comes and
goes as a real bug until you know its cause), mobile and desktop screenshots. Content check: no
article shows the same photo twice (as the cover and again in the text), no raw web address in
visible text (addresses in notes are links labelled by site), no placeholder for a missing value,
every changed URL redirected (301), every page type with its own link preview.
Write a missing-data overview for the club (what to look for in drawers and chronicles), a
README with screenshots, data sources and credits, and a privacy page.
✋ Before anything goes public (repository, deployment, DNS, announcements) ask me.

AFTER LAUNCH – WORKING THROUGH FEEDBACK
I will send short notes, often with screenshots and several at a time. For each one:
- find the cause and fix it where it lives (the shared component, the global rule, the importer),
  then look for the same problem on other pages;
- compare screenshots before and after on a phone and a desktop, run the checks, commit in small
  steps, push, wait for the deployment and check the change on the live site (for example curl
  for a class name) before you tell me it is done; if it is not live yet, say so;
- write each decision down (notes/DECISIONS.md) and apply it everywhere at once: a settled
  conflict ("vysledky.com wins for dates") changes every page, the importer and the HC Lány website
  too when the data is shared (there through its patch files, never in generated data), with a
  301 redirect for every URL that changes;
- keep one page of open questions I can share with the club: what is missing, where sources
  disagree, identity questions with evidence and concrete options. After each round of answers
  move the answered items to a "Resolved" section with the decision and what changed on the site;
- long research (careers of several players, logos) can run in a parallel agent that owns its
  own files; never run an importer that regenerates files the agent is editing.

GROUND RULES
- Never handle passwords, tokens, payments or CAPTCHAs and never accept terms or OAuth grants;
  tell me exactly what to do and continue with the rest.
- Personal data: names, roles, hockey statistics and birth year only, where publicly documented.
  Never full birth dates, weight, addresses, private phones or e-mails, finances or health.
- Identity decisions (is this the same person?) are mine; never merge or publish a guessed
  identity. Rejected candidates go to a "do not propose again" list.
- Internal notes (decisions, research log, needs-review lists) live in a gitignored notes/
  folder and are never published.
- Keep the club's texts verbatim (obvious typos only); never invent facts, results or quotes.
- Code comments, commits (Conventional Commits) and docs in English; talk to me in my language.
- When you need my decision, ask and meanwhile continue with work that does not depend on it.
- The last line of your final message is exactly `<CLUB_NAME> DONE` or
  `<CLUB_NAME> BLOCKED: <reason>`.
```

---

## What HC Lány used, for reference

| What | Where it came from |
| --- | --- |
| Current season (schedule, results, table, stats, line-ups, live score) | GameStats public pages of the BNB Cup |
| Seasons 2004/05–2025/26 | old club website hclany.estranky.cz, the chairman's archive, vysledky.com / vysledky.lidovky.cz, amhl.info and amhl.estranky.cz (via web.archive.org), stredocesky.ceskyhokej.cz, rhml.cz, LeagueRepublic, EliteProspects, opponents' websites (e.g. hcdulkladno.cz in web.archive.org) |
| Player careers outside the club | hokej.cz, EliteProspects, eurohockey.com, official league sites, PHM Cup stats, Wikipedia |
| Photos and videos | Rajče albums, YouTube, the club archive |
| Identity | the crest (castle of Lány), yellow and blue jerseys, the white–red–blue stripe of the crest |
