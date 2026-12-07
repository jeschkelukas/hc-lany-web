# HC Lány – brand book

HC Lány je amatérský hokejový klub z Lán u Rakovníka, obce se zámkem a letním sídlem prezidenta. Hokej se tu hraje od sezóny 1934/35, dnes klub hraje BNB Cup 2. ligu (2021/22–2024/25 BNB Cup 1. liga) na zimním stadionu v Rakovníku. Tento systém je základ nového webu (Astro na Cloudflare, data z GameStats). Směr „Dres“: moderní sportovní web v barvách domácího dresu. Je to responzivní web pro mobil i desktop, ne aplikace.

## Obsah a tón

- Piš česky, věcně a sebevědomě, jako parta, která ví, co hraje. Bez vykřičníků, bez superlativů, bez emoji.
- Titulky říkají fakt: „Lány vyhrály v Rynholci 13:3“, „Derby s Novým Strašecím“. Ne „Skvělý výkon našich borců!“.
- O klubu v první osobě množného čísla („jedeme“, „naše výhra“), fanouškům vykej jen v kontaktních a organizačních textech.
- Jména hráčů na webu vždy „Křestní Příjmení“ (GameStats má „Příjmení Křestní“, převeď). V kartách příjmení velkými písmeny.
- Zápasy a výsledky v pořadí týmů podle rozpisu („Rynholec – HC Lány 3:13“), štítek V/R/P z pohledu Lán. Celý BNB Cup se hraje na jednom zimáku (Rakovník), takže nepiš „doma“ / „venku“ ani „vs“ / „@“. České názvy týmů neskloňujeme (nejde to automaticky), proto ani „proti <soupeř>“: v game logu hráče stojí soupeř sám ve sloupci Soupeř, v hlavičce dvojice v pořadí rozpisu („HC Lány – Rynholec“). Stadion uváděj jen u zápasů jinde (Winter Classic v Dobříši).
- Název soutěže vždy jednotně: „BNB Cup 2. liga“ (2025/26 a dál), „BNB Cup 1. liga“ (2021/22–2024/25); na webu ho skládá jedna funkce (`src/lib/competition.ts`).
- Datum „pá 18. 12. 2026“, čas „20:15“, desetinná čárka („Ø 3,80“), mezera mezi číslem a jednotkou.
- Časy gólů vždy v třetině; třetiny v této lize trvají **15 minut** (GameStats 23:46 = 2. třetina 8:46).
- Zkratky ve statistikách: Z zápasy, G góly, A asistence, B body, TM trestné minuty, OG obdržené góly, Ø průměr, V/VP/R/PP/P výsledky v tabulce, PP prodloužení, SN nájezdy.

## Barvy

- Základ jsou dva dresy. Světlý režim = domácí žlutomodrý dres a led (`surface` #f4f6fb); tmavý režim = tmavomodrý venkovní dres (`surface` #121428).
- Text: `ink` na `surface`, `surface-raised`, `surface-sunken`, `row-ours`; vedlejší text `ink-muted` na stejných plochách. Na `surface-band` a přes fotky `on-band` a `on-band-muted`.
- `primary` je hlavní akce: modrá (`jersey-blue`) ve světlém, žlutá (`jersey-yellow`) v tmavém režimu, text na ní `on-primary`. Odkazy a jména hráčů `link`.
- `accent` (žlutá) je zvýraznění v obou režimech: aktivní položka menu, štítek Zajímavost, proužek u řádku Lán, čísla dresů. Text na ní vždy `on-accent`, nikdy bílá. Žlutou nikdy nepiš jako text na světlém pozadí.
- `surface-band` (navy ze znaku) nese pásy: match center, scoreboard, hlavičku, patičku, hlavičku profilu hráče.
- `row-ours` podbarvuje vše, co patří HC Lány v kontextu soupeřů: řádek v tabulce, naše góly v průběhu.
- Stavy: `live` jen pro probíhající zápas; `win`, `draw`, `loss` jen ve štítcích výsledku a vždy s písmenem V/R/P. Červená ze znaku (`crest-red`) se mimo stavy objevuje jen v trikolóře (`hl-tricolor`).
- `crest-sky`, `castle-cream`, `obec-green` jsou doplňky pro historii, Winter Classic a partnera Obec Lány; na běžných stránkách je nepoužívej.
- Kontrast: všechny textové dvojice splňují WCAG AA v obou režimech, bez výjimek (viz poznámky u tokenů). Štítky V/R/P/PP/SN a LIVE mají bílé písmo v obou režimech; v tmavém jsou výplně středně tmavé, aby bílá měla aspoň 4,5:1 a barvy zůstaly poznat:

  | Token | Světlý | Kontrast s bílou | Tmavý | Kontrast s bílou |
  | --- | --- | --- | --- | --- |
  | `win` (V) | #16794a | 5,4:1 | #1a7f4f | 5,0:1 |
  | `draw` (R) | #5d6283 | 5,9:1 | #646a92 | 5,2:1 |
  | `loss` (P) | #b42318 | 6,6:1 | #cc2f24 | 5,3:1 |
  | `live` (LIVE) | #c8261a | 5,6:1 | #d42c1f | 5,0:1 |

  Starší, zesvětlené tmavé výplně (win #4ccb8f, loss #ff7a6b, draw #a6abcb, live #ff5c4d) měly s bílou jen 2,0–3,1:1 a už se nepoužívají. Ztlumení starších zápasů ve formě (`saturate`) kontrast nesnižuje. Focus je 2px plný prstenec `focus-ring` s 2px mezerou.

## Typografie

- Barlow Condensed (`display`): titulky, skóre, čísla dresů, čísla ve statistikách, tlačítka, menu. Nadpisy a nadtitulky velkými písmeny.
- Barlow (`text`): běžný text, metadata, tabulky.
- Obě rodiny mají celou češtinu; načítej z Google Fonts (`wght` 600–800 pro display, 400–700 pro text), v Astru self-hostuj přes `@fontsource`.
- Styly: `display-xl` hero, `display-l` nadpis stránky, `headline` sekce, `title` karty, `eyebrow` nadtitulek, `score` skóre, `jersey-number` obří číslo v profilu; `body-l` perex a historie, `body`, `body-s` metadata, `stat` čísla v tabulkách, `label` hlavičky tabulek a štítky.
- Všechna čísla v tabulkách, skóre a časech s `font-variant-numeric: tabular-nums`.

## Rozvržení

- Mobil první. Okraje stránky min. `space-4` (16 px), na desktopu obsah max. 1200 px.
- Breakpointy: 520 px (profil hráče se skládá), 720 px (víc sloupců v tabulkách, formy), 900 px (plná navigace), 1200 px (max. šířka).
- Mezery: uvnitř karet `space-4` (mobil) / `space-5` (desktop), mezi kartami `space-5`, mezi sekcemi `space-7` (mobil) / `space-8` (desktop).
- Zaoblení: karty a panely `radius-lg`, tlačítka a selecty `radius-md`, štítky `radius-sm`, LIVE a čipy `radius-pill`.
- Stíny: `shadow-card` jen u samostatných karet (zápas, hráč, novinka, střelci). Tabulky, časová osa a panely mají rámeček `line`, ne stín.
- Tabulky mají sticky hlavičku a ukotvený první sloupec, na mobilu se posouvají vodorovně uvnitř svého rámečku; stránka nikdy nescrolluje do strany.

## Fotky

- Hero na úvodu: dres zepředu s logem (`hero-dres-zepredu-logo.jpg`), text a tmavý přechod vpravo, logo na prsou zůstává vidět, fotka se nezrcadlí; volitelné vlnění látky jen na dresu (ne na obličeji), vypnuté při `prefers-reduced-motion`.
- Články: akční a týmové fotky z Rajčete (`assets/Fotky`) s přechodem `overlay`. Fotka vždy nese alt text.
- Portréty hráčů z GameStats mají různá pozadí, proto je v kartách, seznamech a průběhu zápasu zobrazuj jednotně v modrém duotónu (`hl-duo`). Při najetí se obarví. Barevně jen v hlavičce profilu.
- Fotky v duotónu se obarví po najetí myší i při focusu klávesnicí (jedna společná třída `hl-duo-host` na rodiči), plynule, bez přechodu při `prefers-reduced-motion`; na dotykových zařízeních (`hover: none`) jsou rovnou barevné.
- Hráč bez fotky: nikdy modrý obdélník. Malé velikosti (sestavy, průběh, tabulky) = decentní silueta na `surface-sunken`; karta a profil = velké číslo dresu na přechodu `jersey-blue` → `surface` s logem jako vodoznakem (bez čísla silueta). Soupeři fotky nemají, řádky se zarovnají pevným odsazením.
- Mikrofotky jako ve starých widgetech: sestavy 18×24 px, průběh zápasu a tabulky 21×28 px, zajímavost 33×44 px, zaoblení 3 px.
- Načítání: neutrální `surface-sunken`, pevný poměr stran, fotka se plynule objeví (fade-in); žádné skeletony.
- Alba a videa nevkládej do stránky. Karta vede ven na Rajče (`https://hclany.rajce.idnes.cz/`) nebo YouTube.

## Logo

- Logo klubu je štít „H. C. LÁNY“ se zámkem (`assets/Logos/hc-lany-logo.jpg`). Vždy na bílém kruhu nebo bílém podkladu, i v tmavém režimu. Nepřekresluj ho, nebarvi a nedeformuj.
- Znak Obce Lány (`obec-lany-znak.jpeg`) patří jen k partnerům.
- Loga soupeřů z GameStats; soupeř bez loga dostane iniciály v kruhu (`hl-crest`).

## Navigace a struktura

- Je to responzivní web, ne aplikace: žádná spodní lišta. Od 900 px plné menu, pod 900 px tlačítko „Menu“.
- Menu: Zápasy · Tabulka · Statistiky · Soupiska · Aktuality · Galerie · O klubu. Položka „Úvod“ není – na úvod vede logo s názvem HC LÁNY.
- „Minulé sezóny“ nejsou v hlavním menu: odkaz je v patičce, u přepínačů sezón (Tabulka, Statistiky, Zápasy) a v O klubu.
- Aktuality mají filtry Vše / Reporty / Klub / Akce, Zápasy Vše / Odehrané / Nadcházející (a Mimosoutěžní, jsou-li v sezóně).

## Výsledky, forma, trikolóra

- Forma v tabulce: nejnovější zápas vlevo, odlišený jen větší velikostí (žádný rámeček), starší ztlumené; nad sloupcem nápověda „← nejnovější“, pod tabulkou legenda; každý puntík má popisek (soupeř, skóre, datum) a vede na detail zápasu.
- Pruh výsledků (ticker): nejnovější vlevo s popiskem „Naposledy“, oddělovače, malé štítky, zarovnané skóre.
- Trikolóra je statická (tři stejné třetiny nebo malý akcent), nikdy nepřipomíná progress bar.

## Ikony a pohyb

- Ikony: lineární sada Lucide (2px tah, zaoblené konce), 20–24 px, barva podle textu. Hokejové významy: gól = terč nebo puk, asistence = šipka, vyloučení = časovač, brankář = štít, stadion = mapa, video = play, foto = obrázek, dokument = soubor. Emoji nepoužívej, výjimkou je ★ ve štítku Zajímavost.
- Pohyb střídmě: pulz LIVE tečky, obarvení fotky při najetí, plynulé otevření menu. Vše vypnout při `prefers-reduced-motion`.

## Komponenty

Třídy s prefixem `hl-` jsou v `components/bundle.css` a berou všechny hodnoty z tokenů. Každá komponenta má README s pravidly a náhled:

- **Navigace:** SiteHeader (s pruhem výsledků a mobilním menu), SeasonSwitcher, Footer.
- **Zápasy:** MatchCard, Scoreboard, FactPanel (Zajímavost), Timeline (průběh), Lineup (sestavy).
- **Tabulky:** StandingsTable, ScoringTable.
- **Hráči:** ScorerList, PlayerCard, PlayerProfile.
- **Obsah:** Hero, Card (novinka, report, album, video).
- **Klub:** HistoryTimeline, DocumentList, PartnerWall.
- **Akce:** Button, Badge.

Stránky a datové zdroje popisuje sekce „Web“, historii klubu sekce „Historie HC Lány“. Skutečná data jsou v `assets/Data`.
