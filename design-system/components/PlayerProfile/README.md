# PlayerProfile

Stránka hráče: hlavička s fotkou, kariéra po sezónách a zápasy aktuální sezóny.

- Hlavička (`hl-profile`) na `surface-band`: barevná fotka (jediné místo bez duotónu), obří číslo dresu v pozadí (`jersey-number`, `accent` 14 %), jméno na dva řádky, pozice, pořadí v lize, čtyři velká čísla sezóny.
- Kariéra: jeden řádek na sezónu, sezóna je odkaz do Minulých sezón; aktuální sezóna zvýrazněná (`row-ours`). Ročník 2020/21 se neodehrál (covid), starší sezóny mohou mít týmy A/B.
- Zápasy: datum, soupeř (sám, bez předložky – názvy týmů nejdou automaticky skloňovat), výsledek s V/R/P, G, A, B; řádek vede na detail zápasu.
- Brankář: místo G/A/B sloupce OG a Ø.
- Pod 520 px se hlavička skládá pod sebe (fotka nahoře).

Spotřebitel dodává: hráče z GameStats (aktuální sezóna, zápasy) a kariérní řádky z archivu starého webu.
