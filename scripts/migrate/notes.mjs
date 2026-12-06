// Findings of the manual research that are not produced by the parsers but belong in
// notes/migration-report.md (final placings 2011/12–2019/20, sources that could not be read).
import { report } from "./lib/util.mjs";

const SEC = "Umístění 2011/12–2019/20 – rešerše (zapsáno do data/manual/placements.json)";
const PPS = "Prezentace .pps (nezveřejněno: osobní údaje)";

export function addResearchNotes() {
  const found = [
    "2011-12 A (MOP mužů): 5. místo – zápisy výborových schůzí 2. 4. 2012 a 23. 4. 2012 (https://hclany.estranky.cz/file/135/zapis-c.17_11.pdf, https://hclany.estranky.cz/file/137/zapis-c.18_11.pdf); approx.",
    "2011-12 B (AMHL Slaný): základní část poslední (7.) – článek https://hclany.estranky.cz/clanky/hc-lany-b/hc-lany-b---hc-blue-stredokluky--1-5.html; konečně 4. místo – zápis 23. 4. 2012 (https://hclany.estranky.cz/file/137/zapis-c.18_11.pdf); approx.",
    "2011-12 dorost (MOP dorostu): 1. místo ze 3 – článek https://hclany.estranky.cz/clanky/dorostenci/iv.-turnaj-mop-dorostu.html a zápis 20. 2. 2012 (https://hclany.estranky.cz/file/120/zapis-c.12_11.pdf); approx.",
    "2012-13 B (AMHL Slaný): základní část 2. místo (https://hclany.estranky.cz/clanky/hc-lany-b/hc-lany-b---hc-super-bazar--1-3.html), po prohře v semifinále „dělené třetí místo“ (https://hclany.estranky.cz/clanky/hc-lany-b/hc-lany-b---hc-super-bazar--4-6.html); approx.",
    "2012-13 dorost (MOP dorostu): 1. místo ze 3 – článek https://hclany.estranky.cz/clanky/dorostenci/iv.-turnaj-mop-dorostu-v-sezone-2012-2013.html, potvrzeno tabulkou v PDF po 6. turnaji (https://hclany.estranky.cz/file/158/6.turnaj-2.3.13-kralovice.pdf); approx.",
    "2007-08 A: tabulka https://hclany.estranky.cz/clanky/prubezne-umisteni-hc-lany-a-07_08.html je konečná („KONEČNÁ TABULKA OP“, 4 týmy × 12 zápasů, Lány 2. místo o vzájemné zápasy); uloženo i jako standingsNote. Rozpis A-mužstva má ale jen 6 zápasů.",
    "2021-22 BNB Cup: https://hclany.estranky.cz/clanky/bnb-tabulka-2021-20222.html je „KONEČNÁ TABULKA - 2. skupina“ (10 týmů, Lány 1.), rozparsována do standings + standingsNote. Pozor: řádky 5 a 6 nejsou v pořadí podle bodů (Kralovicko 27 b. na 6. místě) – ponecháno podle zdroje.",
  ];
  for (const l of found) report.add(SEC, l);
  const notFound = [
    "2011-12 A: OK (viz výše). 2012-13 A (MOP mužů): vypadli v nadstavbě/předkole play-off s Obecnicí (zápis 25. 2. 2013, https://hclany.estranky.cz/file/157/zapis-c.16_12.pdf: „A-mužstvo vypadlo a ukončilo tím sezonu“) – číslo umístění nikde není.",
    "2013-14 A (MOP, 14 účastníků podle zápisu 16. 9. 2013): utkání o 13. místo s Dobřichovicemi se neodehrálo (zápis 10. 2. 2014, https://hclany.estranky.cz/file/171/zapis-c.10_2014.pdf) – tedy 13.–14. místo, nejisté, nezapsáno.",
    "2013-14 B, 2014-15 až 2018-19 A i B, 2019-20: žádná tabulka, text ani zápis s konečným umístěním nenalezen (prohledány stránky sezón, týmové podstránky, rozpisy, všechny články v kategoriích hc-lany-a/hc-lany-b/dorostenci a texty všech PDF zápisů ze schůzí).",
    "Tabulky obrázkem: na stránkách sezón 2011/12–2019/20 žádné obrázky s tabulkou nejsou.",
    "Zápisy ze schůzí (PDF) obsahují výsledky a střelce i u zápasů, které rozpisy na webu nemají (např. 2012-13 A: 21. 1. Mníšek 5:3, 2. 2. Černošice B 4:6, 17. 2. a 23. 2. 2013 Obecnice 4:7 a 1:2; 2013-14 A, kde rozpis chybí úplně). Do data/seasons nepřeneseno (volný text).",
  ];
  for (const l of notFound) report.add(SEC, l);
  const pps = [
    "2009-10 A: https://hclany.estranky.cz/file/51/hc-lany-a.pps",
    "2009-10 B: https://hclany.estranky.cz/file/53/hc-lany----b---prezentace.pps",
    "2009-10 dorost: https://hclany.estranky.cz/file/52/prezentace1.pps",
    "2011-12 A: https://hclany.estranky.cz/file/134/hc-lany-a-prezentace.pps",
    "2011-12 B: https://hclany.estranky.cz/file/136/hc-lany----b.pps",
    "2011-12 dorost: https://hclany.estranky.cz/file/118/hc-lany---dorost.pps",
    "2012-13 dorost: https://hclany.estranky.cz/file/159/hc-lany---dorost-2012_2013.pps",
  ];
  for (const l of pps) report.add(PPS, `${l} – vyhodnocení sezóny; tabulky z ní přepsané do data/manual/placements.json (2009/10 B, 2011/12 A a B) a do článku o dorostu 2012/13; soubor se kvůli datům narození nezveřejňuje.`);
}
