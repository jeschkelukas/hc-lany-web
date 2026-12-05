# Web

Struktura nového webu HC Lány. Statický web v Astru na Cloudflare, data z GameStats se přegenerují pravidelně (při zápase častěji kvůli LIVE). Responzivní web, ne aplikace.

## Stránky

Staré adresy `/novinky/`, `/tym/` a `/archiv/` přesměrovávají (301) na nové (`public/_redirects`).

| Stránka | URL | Obsah (komponenty) |
| --- | --- | --- |
| Úvod | `/` | SiteHeader s pruhem výsledků, Hero (příští zápas nebo akce), match center (MatchCard nadcházející + poslední výsledek), výřez StandingsTable okolo Lán, ScorerList (top 3), novinky (Card), Winter Classic, Rajče a YouTube (Card), PartnerWall, Footer |
| Zápasy | `/zapasy/` a `/zapasy/2022-23/` | SeasonSwitcher, filtry Vše/Odehrané/Nadcházející (+ Mimosoutěžní), MatchCard po měsících |
| Detail zápasu | `/zapas/2026-12-04-rynholec/` | Scoreboard, FactPanel, karty Průběh (Timeline) a Sestavy (Lineup ×2), report a fotky, pokud jsou |
| Tabulka | `/tabulka/` a `/tabulka/2022-23/` | SeasonSwitcher, StandingsTable |
| Statistiky | `/statistiky/` a `/statistiky/2022-23/` | ScorerList, ScoringTable, brankáři (OG, Ø) |
| Soupiska | `/soupiska/` | PlayerCard po pozicích (brankáři, obránci, útočníci) |
| Hráč | `/hrac/lukas-jeschke/` | PlayerProfile: hlavička, kariéra po sezónách (odkazy do Minulých sezón), zápasy sezóny |
| Minulé sezóny | `/sezony/` a `/sezony/2022-23/` | H1 „HC Lány v uplynulých sezónách“; umístění v každé sezóně a graf vývoje; seznam ročníků od 2006/07 (2020/21 neodehrána), u ročníku rozpis, tabulka, bodování; turnaje o putovní pohár A. Bechyně |
| O klubu | `/klub/` | Historie (HistoryTimeline + text), Výbor, Dokumenty (DocumentList), Zápisy ze schůzí, Partneři, Kontakt s mapou (Lány, zimák Rakovník) |
| Galerie a videa | `/galerie/` | Card alb (Rajče) a videí (YouTube), vše odkazy ven |
| Aktuality | `/aktuality/` a `/aktuality/<slug>/` | filtry Vše/Reporty/Klub/Akce, Card s náhledem podle typu, článek (reporty ze zápasů: střelci s asistencemi, třetiny, vyloučení) |
| 404 | | krátký text, odkaz na úvod a rozpis |

## Data

- **GameStats** (`https://mini.gamestats.cz/i/bnb-cup`): rozpis a výsledky, LIVE, tabulka, třetiny, průběh (jen góly), sestavy s G/A, kanadské bodování, soupiska s fotkami, profily hráčů.
- **Ručně:** vyloučení (GameStats je nemá), zajímavosti k zápasům (`{player, text}`), mimosoutěžní zápasy, články.
- **Archiv** starého webu (`hclany.estranky.cz`, „HC Lány v uplynulých sezónách“): rozpisy, tabulky a bodování v HTML tabulkách od 2006/07; některé ročníky dělené na A, B a dorost, 2021/22 na AMHL Slaný a BNB Cup Rakovník.
- **Odkazy ven:** fotky `https://hclany.rajce.idnes.cz/`, videa `https://www.youtube.com/user/lomberaci/playlists`.

## Akce a místa

- Všechny zápasy BNB Cupu: Zimní stadion Rakovník (označení „domácí“ je jen formální).
- Winter Classic: Zimní stadion Dobříš, pod širým nebem, proti SK Viktoria Nové Strašecí (2026 výhra 10:4, 2. ročník 9. 1. 2027).
- Kontakt: Hokejový klub Lány, z.s., Berounská 56, 270 61 Lány, 731 189 216, hclany@seznam.cz.
