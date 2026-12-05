# Design systém – nový web HC Lány

Vytvoř kompletní design systém pro **úplně nový web amatérského hokejového klubu HC Lány**. Stavíme na zelené louce. Starý web (hclany.estranky.cz) je jen zdroj obsahu, ne vzor vzhledu. Web má působit jako moderní web hokejového klubu dnešní doby, ale s duší malého klubu z obce, kde hraje parta kamarádů od roku 1934.

Přiložené podklady:
- `assets/logo/hc-lany-logo.jpg`: logo klubu
- `assets/photos-*`: fotky
- `data/*.json`: reálná data ze sezóny, ukázky detailu zápasu a hráče, archiv
- `data/klub.json`: kontakty, sponzoři, dokumenty, barvy
- `content/historie-hc-lany.md`: historie klubu

Ve všech ukázkách používej tato skutečná data a jména, žádné lorem ipsum.

## Klub v kostce
- **HC Lány**, Hokejový klub Lány, z.s. Lány u Rakovníka jsou obec se zámkem, letním sídlem prezidenta republiky. Zámek je i v logu klubu.
- Hokej se tu hraje od sezóny 1934/35. Začínalo se na zámeckém rybníku a za války nastoupilo LTC Praha s reprezentanty. Historie je na co být hrdý.
- Dnes klub hraje amatérskou **BNB Cup 2. ligu** na **zimním stadionu v Rakovníku**. Vlastní zimák nemá. Třetiny trvají 15 minut a statistiky jdou z GameStats.
- Vlastní akce klubu: **Winter Classic**, zápas pod širým nebem s Novým Strašecím v Dobříši (tradice od roku 2026).

## Značka
- **Logo** je štít „H. C. LÁNY“ se zámkem v kruhu a okrajem v trikolóře (bílá, červená, modrá). Je na dresech i na GameStats. Logo se nepřekresluje, jen se navrhnou pravidla použití: ochranná zóna, minimální velikost, logo na světlém, tmavém a fotografickém pozadí.
- **Znak Obce Lány** (zelený štít s jetelem) je na rukávu dresu. Patří mezi partnery, není to logo klubu.
- **Barvy:**
  - Výchozí jsou **domácí dresy**: sytě žlutá `#F5C518` a královská modrá `#2F3F94`.
  - Doplňkové barvy z loga: navy `#2E2D6E`, červená `#E0392B`, nebeská `#67BDEA`, krémová `#DBD8AA`.
  - Červenou použij střídmě, hlavně na LIVE a prohry.
  - Navrhni úplnou paletu se škálami odstínů a sémantickými tokeny: primary, accent, surface, text, border, success, warning, danger, live.
- **Dark mode** je plnohodnotný, ne převrácené barvy. Vychází z **tmavých venkovních dresů**: navy `#212455`, téměř černá `#161726` a žluté akcenty (fotky `photos-dark-jerseys`). Světlý režim je inspirovaný žlutými domácími dresy a ledem.
- **Typografie:**
  - Na nadpisy, skóre, čísla dresů a statistiky použij výrazné kondenzované bezpatkové písmo, dnes typické pro sport (Oswald, Barlow Condensed, Bebas Neue a podobně). Vyber a zdůvodni.
  - K tomu dobře čitelné písmo na text s plnou podporou češtiny (ěščřžýáíéůú ĚŠČŘŽ).
  - Tabulková čísla musí být zarovnaná (tabular figures).
- **Tón:** sebevědomý, sportovní a trochu hrdě lokální, ne korporátní. Česky, bez anglicismů tam, kde existuje běžné české slovo.

## Trendy, které chci
Inspiruj se tím, co dnes dělají weby hokejových klubů (NHL, Tipsport extraliga, Chance liga). Nekopíruj žádný konkrétní klub ani ligu.
- Velký **hero** přes celou šířku s fotkou (např. `hero-zada-dres-hc-lany-20.jpg` nebo týmová fotka) a s přechodem nebo duotónem do klubových barev.
- **Match center** nahoře: příští zápas s odpočtem, poslední výsledek a LIVE stav s pulzujícím odznakem a skóre.
- Pruh výsledků (ticker) a karty zápasů s logy soupeřů.
- Hráčské karty s velkým číslem dresu na pozadí, fotkou a klíčovými statistikami.
- Tabulky jako ve sportovních aplikacích: sticky hlavička, zvýraznění řádku HC Lány, řazení podle sloupců, forma posledních zápasů (V/R/P puntíky).
- **Přepínač sezóny** všude, kde jsou data (tabulka, bodování, rozpis, hráč).
- Novinky v mřížce karet a sekce galerie a videí s náhledy (odkazy vedou ven na Rajče a YouTube).
- Stěna partnerů, výrazná patička s kontakty.
- Hlavní je mobil: spodní navigace nebo kompaktní menu, palcem ovladatelné prvky, tabulky čitelné na 360 px šířky (horizontální scroll s ukotveným prvním sloupcem).
- Jemné animace a mikrointerakce, které respektují `prefers-reduced-motion`.

## Rozsah design systému
1. **Základy (foundations):** barvy a tokeny pro světlý i tmavý režim, typografie (škála, výšky řádků), mřížka a breakpointy, mezery, zaoblení, stíny a elevace, ikony (styl a sada pro hokej: gól, asistence, vyloučení, brankář, stadion, kalendář, video, foto, dokument), práce s fotkami (ořezy, overlaye, duotón), pohyb.
2. **Komponenty včetně stavů** (výchozí, hover, focus, aktivní, disabled, načítání, prázdný stav, chyba):
   - hlavička a navigace (desktop, mobil), patička, drobečková navigace
   - tlačítka, odkazy, štítky a odznaky (LIVE, V/R/P, pozice B/O/Ú, „Zajímavost“)
   - **karta zápasu**:
     - nadcházející
     - live
     - odehraný: výhra / remíza / prohra / prodloužení / nájezdy
     - odložený
     - mimosoutěžní (Winter Classic)
   - **match hero** se skóre, třetinami, datem a stadionem
   - **časová osa zápasu**:
     - třetiny po 15 minutách
     - gól se střelcem a asistencemi, s průběžným skóre
     - u HC Lány fotky hráčů
     - u všech hráčů prokliky na profil
   - **sestavy obou týmů** (brankáři, obránci, útočníci, G/A/TM). U brankáře „3 OG · Ø 3,80 v sezóně“.
   - info panel **Zajímavost** (např. „Petr Brejník #20 vstřelil svůj první gól v BNB Cupu…“) s fotkou hráče
   - **tabulka ligy** (pořadí, Z, V, VP, R, PP, P, skóre, body, forma), zvýrazněný řádek HC Lány, logo nebo iniciály týmů bez loga
   - **kanadské bodování** (Z, G, A, B, TM, pořadí v lize), řazení a přepínač sezóny
   - **hráčská karta** a **řádek soupisky**, rozdělení podle pozic
   - **profil hráče**: hero s fotkou a číslem, statistiky sezóny, kariérní tabulka po sezónách (každá sezóna je proklik do archivu daného ročníku), zápasy (game log)
   - přepínač sezóny / archivu
   - karta novinky, report ze zápasu (střelci s asistencemi, třetiny, vyloučení)
   - galerie a videa (karta alba Rajče, karta videa YouTube)
   - seznam dokumentů (PDF), seznam zápisů ze schůzí
   - časová osa historie po desetiletích
   - partneři, kontakt s mapou (Lány a zimák Rakovník)
3. **Šablony stránek** jako ukázka použití systému. Každá na mobilu i desktopu, ve světlém i tmavém režimu:
   - **Úvod**: hero, match center, poslední výsledky, tabulka v kostce, nejlepší střelci, novinky, Winter Classic, galerie a videa, partneři
   - **Zápasy**: rozpis a výsledky sezóny s filtry (vše / doma / venku / odehrané / nadcházející)
   - **Detail zápasu** podle `data/zapas-detail-ukazka.json` (HC Lány – Rynholec)
   - **Tabulka** s přepínačem sezóny
   - **Statistiky**: kanadské bodování a brankáři
   - **Soupiska** podle `data/season-2026-27-soupiska.json`
   - **Detail hráče** podle `data/hrac-detail-ukazka.json`
   - **Archiv sezón** (`data/archiv-seznam-sezon.json`) a **detail ročníku** (`data/archiv-sezona-2022-23.json`): rozpis, tabulka a bodování daného roku. 2020/21 se neodehrála kvůli covidu. Některé starší ročníky mají týmy A/B a dorost.
   - **Klub**: historie (`content/historie-hc-lany.md`), výbor, dokumenty, zápisy ze schůzí, partneři, kontakt
   - **Galerie a videa**: rozcestník na Rajče a YouTube
   - **404**

## Technické mantinely
- Web poběží na **Astro**, nasazený na **Cloudflare** (Pages nebo Workers), staticky generovaný a s pravidelným přegenerováním dat z GameStats.
- Tokeny dodej jako **CSS custom properties**: `:root` pro světlý režim, `[data-theme="dark"]` a `prefers-color-scheme` pro tmavý. Případně i mapování do Tailwind 4 `@theme`.
- Komponenty navrhuj tak, aby šly přepsat do `.astro` komponent bez těžkého JS. Interaktivita (řazení tabulek, přepínač sezóny, odpočet, live) jako malé ostrůvky.
- Přístupnost: kontrast WCAG AA v obou režimech (pozor na žlutou na bílé), viditelný focus, sémantické tabulky, alt texty.
- Výkon: fotky ve WebP/AVIF s `srcset`, maximálně 2 webové fonty, žádné zbytečné knihovny.

## Výstup
- Přehledná stránka design systému: foundations, komponenty, šablony, a u každé komponenty krátké pravidlo použití (kdy ano, kdy ne).
- Exportovatelné tokeny (CSS proměnné) a pojmenování komponent, které převezmu do Astra.
- Nejdřív mi ukaž 2–3 směry stylu, každý jako úvodní stránku a detail zápasu na mobilu, ve světlém i tmavém režimu. Po výběru dotáhni zvolený směr do kompletního systému.
