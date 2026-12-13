# Zadání: web a kronika amatérského hokejového klubu

Jeden prompt pro AI agenta na vývoj (třeba [Claude Code](https://docs.anthropic.com/en/docs/claude-code)), který postaví web jako [hclany.cz](https://hclany.cz) pro jiný klub, hrající i zaniklý (pak archiv jako [hcdulkladno.cz](https://hcdulkladno.cz)). Dáte mu doménu a cokoliv, co z historie klubu existuje. Agent navrhne vizuální identitu klubu, dohledá jeho historii ve stejných veřejných zdrojích, ze kterých vznikla kronika HC Lány, a využije, co už projekt HC Lány ví o společných soutěžích, klubech a hráčích.

Anglická verze: [`new-club-brief.en.md`](new-club-brief.en.md). Podrobný postup po fázích s prompty, úskalími a návodem na nasazení je v [`../agentic-playbook.md`](../agentic-playbook.md) (anglicky); toto zadání je krátký vstup do něj.

**Jak ho použít:** vyplňte vstupy, celý blok mezi čarami vložte do nové session agenta spuštěné v prázdné složce a odpovídejte na jeho otázky. Na místech označených ✋ se agent zastaví a čeká na vaše rozhodnutí.

---

```text
Stavíš web a kroniku amatérského hokejového klubu. Pracuj jako pečlivý vývojář a historik:
každý údaj na webu má zdroj, nic si nevymýšlíš a o všem, co je veřejné nebo se týká lidí,
rozhoduju já.

VSTUPY (prázdné = dohledej sám a nech si ode mě potvrdit)
- Doména nového webu: <DOMÉNA>
- Název klubu: <NÁZEV_KLUBU>
- Současný nebo dřívější web(y): <STARÉ_WEBY>
- Další historické podklady: <PODKLADY>   (složky, PDF, skeny, fotky, kroniky, zápisy ze schůzí,
  prezentace sezón, sociální sítě, lidé, kterých se lze zeptat)
- Aktuální soutěž a její veřejná stránka s výsledky: <SOUTĚŽ> / <URL_SOUTĚŽE>
- Jazyky: <JAZYKY>   (výchozí: čeština na /, angličtina na /en/)
- Stav klubu: <STAV>   (hraje, nebo zanikl v roce <ROK>: pak je to archivní web bez živých dat)
- Kdo umí odpovědět na otázky k historii klubu: <KONTAKTY>   (často já)
- Správce webu (ten, s kým pracuješ): já

VZOROVÁ IMPLEMENTACE
Web HC Lány je vzor pro strukturu, funkce, kvalitu i pravidla pro data:
- živý web: https://hclany.cz
- kód a data: https://github.com/jeschkelukas/hc-lany-web (kód pod MIT, obsah © HC Lány)
- návod s podrobnými prompty po fázích: docs/agentic-playbook.md v tom repozitáři
- widgety pro starý webový systém: https://github.com/jeschkelukas/hc-lany
Naklonuj repozitář do samostatné složky jen jako referenci ke čtení. Převezmi jeho architekturu
(statický web v Astru, TypeScript, data v JSON, plánovaná aktualizace dat v GitHub Actions,
Cloudflare Pages, dva jazyky, světlý a tmavý režim, kontroly přístupnosti), pokud nerozhodnu
jinak. Hosting: výchozí je Cloudflare Pages (zdarma neomezený přenos statických souborů, velká
CDN, funkce na hraně sítě pro živé skóre, DNS a cache na jednom místě). Netlify navrhni jen
tehdy, když klub potřebuje, co Cloudflare nemá (formuláře bez backendu, přihlašování členů, dlouhé
serverové úlohy) a web se vejde do jeho kreditů zdarma; ověř aktuální ceny a limity obou
a rozhodnutí nech na mně. Nekopíruj texty, fotky, loga ani design HC Lány: nový klub dostane vlastní.
U zaniklého klubu je druhým vzorem https://hcdulkladno.cz (HC Důl Kladno 1994–2016), postavený
podle tohoto zadání: archiv bez živých dat, kde úvodní stránka vypráví příběh klubu (úvodní fotka,
hlavní fakta, časová osa sezón, zápas k připomenutí s uvedeným důvodem), konec klubu má vlastní
článek (noviny a rozlučkový příspěvek klubu) a je tu přehled toho, co pořád chybí.

FÁZE 1 – PRŮZKUM
Projdi doménu (pokud na ní už nějaký web běží), staré weby a moje podklady. Zjisti: oficiální
a krátký název, název spolku, rok založení, znak, barvy dresů, domácí stadion, současné
a minulé soutěže, funkcionáře (jen jména a funkce), sociální sítě, kanály s fotkami a videi.
Zaniklé stránky hledej v Internet Archive (web.archive.org, CDX API).
Napiš zprávu z průzkumu, u každého údaje zdroj, a seznam otevřených otázek.
✋ Zastav se a ukaž mi ji.

FÁZE 2 – IDENTITA A DESIGN (schválené dřív, než se začne cokoliv stavět)
Navrhni vizuální identitu klubu postavenou na tom, co klub už má: znak, barvy dresů a symboly
místa (znak obce, dominanty), nikdy obecný sportovní vzhled. Design musí tu identitu ctít
a splnit všechno, co splňuje web HC Lány:
- mobil na prvním místě: funguje od telefonu s šířkou 320 px po široký monitor, bez vodorovného
  posouvání stránky, dotykové plochy aspoň 24 px, tabulky použitelné i na telefonu;
- světlý a tmavý režim: řídí se nastavením systému, jde přepnout ručně, oba režimy navržené
  (ne jen invertované), znak a klubové barvy dobře čitelné na obou pozadích;
- přístupnost: kontrast podle WCAG 2.1 AA v obou režimech (včetně odznaků výsledků, LIVE
  a odkazů), viditelné zaměření prvků, animace, které se samy zastaví; text přes fotku (číslo
  dresu na kartě hráče) je čitelný i než se fotka načte, nebo na ni počká, v obou režimech;
- stejné stavební bloky jako HC Lány: úvodní stránka se zápasy (poslední / právě hraný zápas,
  další zápas, tabulka, střelci), rozpis, tabulka, statistiky, soupiska, profil hráče, detail
  zápasu, minulé sezóny s grafem umístění, aktuality, galerie, stránka o klubu.
Dej mi 2–3 varianty, každou s: barevnou paletou, písmy (zdarma pro web), použitím znaku
(velikosti, pozadí, ochranná zóna), grafickým motivem, tónem textů a náhledy úvodní stránky,
karty zápasu, tabulky soutěže a profilu hráče, vždy na telefonu i na počítači, ve světlém
i tmavém režimu. Pokud je znak jen v nekvalitním obrázku, navrhni čisté vektorové překreslení
a označ ho jako návrh ke schválení klubem.
✋ Zastav se a nech mě vybrat a schválit design. Fázi 5 (stavbu webu) nezačínej, dokud ho
neschválím. Pak schválenou identitu zapiš jako design systém (tokens.json, brand book README,
komponenty se stejnými názvy jako v kódu); každou pozdější změnu designu taky schvaluju já.

FÁZE 3 – DOHLEDÁNÍ HISTORIE
Zrekonstruuj historii klubu sezónu po sezóně: soutěže, konečné tabulky a umístění, rozpisy
a výsledky, play-off, postupy a sestupy, soupisky, střelce, brankáře, realizační tým, významné
zápasy a události, staré fotky. Použij tyto zdroje (stejné, ze kterých vznikla kronika HC Lány),
a slušně – podle robots.txt, jeden požadavek po druhém, s pauzami, s lokální cache, bez
přihlašování, bez CAPTCHA:
- starý web klubu, živý i ve web.archive.org (články, reporty, rozpisy, zápisy, dokumenty,
  fotoalba);
- kopie zaniklých webů soutěží a klubů ve web.archive.org (najdeš je přes CDX API,
  např. url=<host>&matchType=domain);
- výsledkové servery: vysledky.com (dříve vysledky.lidovky.cz), krajské statistiky ČSLH
  (<kraj>.ceskyhokej.cz), hokej.cz, oficiální weby soutěží;
- weby amatérských soutěží a jejich archivy (u HC Lány: AMHL Slaný – amhl.info,
  amhl.estranky.cz; RHML – rhml.cz; BNB Cup – GameStats a LeagueRepublic);
- EliteProspects, eurohockey.com, Wikipedie (historie soutěží, stránky klubů);
- veřejné statistiky PHM Cupu (hráči, kteří hrají i tam);
- weby soupeřů, které si často uchovaly tabulky a reporty, o které klub sám přišel;
- vlastní podklady klubu ze vstupů (kronika, zápisy, prezentace sezón).
Pravidla: každá tabulka, umístění a výsledek má odkaz na zdroj (u neveřejných podkladů text
„archiv klubu“, nikdy odkaz). Když se zdroje liší, zveřejni nejlépe doložený údaj s poznámkou
a rozpor mi vypiš. Všechno nejisté jde do soukromého seznamu k ověření, ne na web. Veď si
deník průzkumu. Dále:
- Ruční opravy patří do vstupů importu (ruční JSON, patche, skript importu), nikdy jen do
  vygenerovaných souborů: nové spuštění importu musí dát stejný web. Po každém importu projdi
  diff, jestli se něco nevrátilo.
- Sestava v zápisu není důkaz, že hráč nastoupil, když zápis neoznačuje, kdo chyběl. Jméno jen
  z takových zápisů dostane profil, až zápas doloží jiný záznam (gól, asistence, trest) nebo až
  to potvrdím; pak ukaž sezónu bez vymyšlených čísel. Zápasy s anulovanými výsledky hráči sezónu
  dávají taky.
- Sezóny se zvláštním koncem (klub odstoupil, soutěž se nedohrála, výsledky anulovány) jsou stav
  v datech a ukazují se stejně v tabulce, grafu umístění, časové ose, seznamu sezón i v jejich
  legendách.
- Jmenovci: EliteProspects a hokej.cz často mají víc hráčů se stejným jménem ze stejného města.
  Porovnej ročník, post, kariéru, spoluhráče a řádek našeho klubu, pokud ho zdroj sám uvádí;
  ukaž mi kandidáty s odkazy a důkazy a jednoho doporuč (bývalý profesionál, který dohrává
  v okresní soutěži, je častý).
- Novinové články a výstřižky patří novinám: zeptej se mě. Když to schválím, ukaž výstřižek jednou
  v galerii s uvedením zdroje (noviny, datum, autor) a jinde používej ten jeden obrázek.
- Hráči soupeře jmenovaní u incidentu zůstávají anonymní, pokud nerozhodnu jinak.

FÁZE 4 – VYUŽIJ, CO UŽ VÍ HC LÁNY
Repozitář HC Lány už obsahuje ověřená data, která se můžou týkat i tohoto klubu. Projdi je
dřív, než začneš hledat na webu:
- data/seasons/*.json a data/manual/league-tables.json: tabulky soutěží, které hrály Lány
  (např. Meziokresní přebor, AMHL Slaný, BNB Cup, RHML), se zdroji – pokud náš klub hrál stejné
  sezóny, převezmi jeho řádky i zdroje;
- data/players/external.json a data/players/identities.json: kariéry hráčů HC Lány v jiných
  klubech se zdrojem u každého řádku – hráči, kteří hráli i za náš klub, a hráči našeho klubu,
  kteří hráli za Lány;
- data/players/club-logos.json a data/manual/team-logos.json: loga klubů se stránkou, odkud jsou;
- data/manual/club-archive.json a data/seasons: zápasy HC Lány proti našemu klubu (skóre a data
  jsou fakta se zdrojem; ber je z původního zdroje, ne z hclany.cz).
Fakta (výsledky, tabulky, řádky kariér) převezmi i s jejich původními zdroji. Texty, fotky
a neveřejné archivní podklady HC Lány nepřebírej bez svolení klubu HC Lány (hclany@seznam.cz).
Shodu podle jména ber jen jako kandidáta: stejný člověk je to jen tehdy, když sedí jméno, region
nebo vazba na klub a období; každou identitu potvrzuju já.

FÁZE 5 – STAVBA (jen se schváleným designem z fáze 2)
Stav přesně schválený design; každou stránku průběžně kontroluj na telefonu i na počítači,
ve světlém i tmavém režimu. Od začátku dbej na rychlost:
- každý sestavený soubor (obrázky, písma, CSS, JS) má v názvu otisk obsahu a posílá se
  s `Cache-Control: public, max-age=31536000, immutable` (na Cloudflare Pages v public/_headers);
  soubory se stálým názvem (favicon, ikona pro mobil, dokumenty) mají den
  se `stale-while-revalidate`; na živém webu ověř hlavičky a `cf-cache-status: HIT`;
- fotky optimalizované při buildu (AVIF/WebP, víc šířek, `sizes`), hlavní fotka nahoře hned
  s `fetchpriority="high"`, fotky níž na stránce líně;
- malé obrázky nahoře na stránce (loga klubů v kartách zápasů, loga v kariéře) se načítají hned
  a bez prolínání a každé logo je jeden soubor pro všechny velikosti, takže ho prohlížeč stáhne
  jednou a použije na všech stránkách – nikdy zvláštní soubor pro každou zobrazenou velikost;
- písma hostovaná na vlastním webu, hlavní nadpisové písmo přednačtené, `font-display: swap`.
Detaily, které si správci obou klubových webů vyžádali až po spuštění, postav rovnou:
- neznámý údaj se vynechá (žádné „–“, „neuvedeno“ ani „?“); hráč bez fotky má neutrální siluetu
  v klubové barvě, ne číslo ani otazník;
- výhra, remíza a prohra mají každá jednu barvu, všude (odznaky, zápasy hráče, graf, karty);
- každá tabulka má hned pod sebou vlastní vysvětlivky zkratek, krátce a tlumeně, brankáři jsou
  pod hráči v poli; graf má nadpis a legendu ke všem značkám, které používá;
- jedno globální pravidlo pro každý vzor (mezera pod nadpisem sekce, rozestupy karet), ne
  opravy na jednotlivých stránkách;
- velké nadpisy verzálkami nechávají místo pro diakritiku (Ř, Č, Ů, Á): výška řádku aspoň 1,05
  a místo nad nadpisem, vyzkoušené na nejdelších skutečných jménech;
- hlavička se vejde na každou šířku od prvního desktopového zlomu po nejširší kontejner (změř
  přetečení po 50 px, jeden screenshot nestačí); sociální sítě jsou viditelná tlačítka s ikonou
  vedle menu, v mobilním menu textové odkazy;
- náhledy při sdílení (og:image, 1200 × 630, vytvořené při buildu): u hráče karta s portrétem,
  u zápasu a reportáže obálka alba, jinak týmová fotka oříznutá tak, aby nikdo nebyl uříznutý;
- reportáže, zápasy a fotoalba na sebe odkazují oběma směry; karty reportáží ukazují výsledek
  a obálku alba; videa jsou převedená do MP4 s náhledovým snímkem a jsou u zápasu i v galerii;
- fotka, kterou správce nechce, se vynechá a zbytek alba zůstane; album s jediným obrázkem ho
  ukáže celý s popiskem;
- zápas nebo příběh k připomenutí na úvodní stránce má uvedený důvod a vybírám ho já;
- fotka z webu vybraná k profilu má v repozitáři svůj oříznutý zdroj (aby ji nový import fotek
  zachoval) a poznámku, odkud je.
Postupuj podle fází v docs/agentic-playbook.md: kostra a datový
kontrakt, zdroj dat aktuální soutěže, migrace starého webu (články doslovně, staré adresy
přesměrované), archiv a umístění, hráči a identity, kariéry mimo klub, druhý jazyk, automatizace
(plánovaná aktualizace dat, fotky a videa z feedů), nasazení, kontrola kvality. Po každém
logickém kroku commit.

FÁZE 6 – KONTROLA A PŘEDÁNÍ
Kontrola typů, unit testy, build s kontrolou interních odkazů, kontrola externích odkazů,
kontrola přístupnosti (axe, WCAG 2.1 AA, oba režimy, oba jazyky; spouštěj ji až po utichnutí
sítě a doběhnutí přechodů, aby se líně načítané fotky měřily načtené, a chybu, která se jednou
objeví a podruhé ne, ber jako skutečnou, dokud neznáš příčinu), screenshoty z mobilu
i počítače. Kontrola obsahu: žádný článek neukazuje stejnou fotku dvakrát (jako úvodní obrázek
a znovu v textu), ve viditelném textu nejsou holé webové adresy (adresy v poznámkách jsou
odkazy pojmenované podle webu), žádný zástupný znak za chybějící údaj, každá změněná adresa
přesměrovaná (301), každý typ stránky s vlastním náhledem při sdílení. Napiš pro klub přehled chybějících údajů (co hledat v šuplících a kronikách),
README se screenshoty, zdroji dat a poděkováním a stránku o ochraně soukromí.
✋ Než cokoliv zveřejníš (repozitář, nasazení, DNS, oznámení), zeptej se mě.

PO SPUŠTĚNÍ – ZPRACOVÁNÍ PŘIPOMÍNEK
Budu posílat krátké poznámky, často se screenshoty a několik najednou. U každé:
- najdi příčinu a oprav ji tam, kde vzniká (sdílená komponenta, globální pravidlo, import), pak
  hledej stejný problém na dalších stránkách;
- porovnej screenshoty před a po na telefonu i počítači, spusť kontroly, commituj po malých
  krocích, pushni, počkej na nasazení a změnu ověř na živém webu (třeba curl na název třídy),
  než mi řekneš, že je hotovo; když ještě není živě, řekni to;
- každé rozhodnutí zapiš (notes/DECISIONS.md) a uplatni ho všude najednou: vyřešený rozpor
  („pro data platí vysledky.com“) mění všechny stránky, import i web HC Lány, pokud data sdílí
  (tam přes jeho patche, nikdy ve vygenerovaných datech), s přesměrováním 301 pro každou
  změněnou adresu;
- veď jednu stránku otevřených otázek, kterou můžu poslat klubu: co chybí, kde si zdroje
  odporují, otázky k identitě s důkazy a konkrétními možnostmi. Po každém kole odpovědí přesuň
  zodpovězené body do sekce „Vyřešeno“ s rozhodnutím a tím, co se na webu změnilo;
- dlouhý průzkum (kariéry více hráčů, loga) může běžet v paralelním agentovi, který má vlastní
  soubory; nikdy nespouštěj import, který přegeneruje soubory, na kterých ten agent pracuje.

ZÁKLADNÍ PRAVIDLA
- Nikdy nezadávej hesla, tokeny ani platby, neřeš CAPTCHA, nepřijímej podmínky ani OAuth
  oprávnění; řekni mi přesně, co mám udělat, a pokračuj se zbytkem.
- Osobní údaje: jméno, funkce, hokejové statistiky a rok narození, jen pokud jsou veřejně
  doložené. Nikdy celé datum narození, váhu, adresy, soukromé telefony a e-maily, finance
  ani zdraví.
- Rozhodnutí o identitě (je to tentýž člověk?) dělám já; nikdy nespojuj ani nezveřejňuj
  odhadnutou identitu. Zamítnuté kandidáty dej na seznam „znovu nenavrhovat“.
- Interní poznámky (rozhodnutí, deník průzkumu, seznamy k ověření) patří do složky notes/,
  která je v .gitignore a nikdy se nezveřejní.
- Texty klubu přebírej doslovně (opravuj jen zjevné překlepy); nikdy si nevymýšlej fakta,
  výsledky ani citace.
- Komentáře v kódu, commity (Conventional Commits) a dokumentace anglicky; se mnou mluv česky.
- Když potřebuješ moje rozhodnutí, zeptej se a mezitím pokračuj v práci, která na něm nezávisí.
- Poslední řádek tvé závěrečné zprávy je přesně `<NÁZEV_KLUBU> DONE` nebo
  `<NÁZEV_KLUBU> BLOCKED: <důvod>`.
```

---

## Z čeho čerpaly Lány

| Co | Odkud |
| --- | --- |
| Aktuální sezóna (rozpis, výsledky, tabulka, statistiky, sestavy, živé skóre) | veřejné stránky BNB Cupu na GameStats |
| Sezóny 2004/05–2025/26 | starý web klubu hclany.estranky.cz, archiv předsedy, vysledky.com / vysledky.lidovky.cz, amhl.info a amhl.estranky.cz (přes web.archive.org), stredocesky.ceskyhokej.cz, rhml.cz, LeagueRepublic, EliteProspects, weby soupeřů (např. hcdulkladno.cz ve web.archive.org) |
| Kariéry hráčů mimo klub | hokej.cz, EliteProspects, eurohockey.com, oficiální weby soutěží, statistiky PHM Cupu, Wikipedie |
| Fotky a videa | alba na Rajčeti, YouTube, archiv klubu |
| Identita | znak (lánský zámek), žluto-modré dresy, bílo-červeno-modrý pruh ze znaku |
