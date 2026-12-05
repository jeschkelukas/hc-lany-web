# ScoringTable

Kanadské bodování HC Lány za sezónu; řazení podle bodů, pak gólů.

- Sloupce: #, Hráč, Z, G, A, B (tučně), TM, Liga (pořadí v celé lize, `ink-muted`).
- Hráči s 0 zápasy se nezobrazují.
- Jméno je odkaz na profil hráče; řádek lze rozšířit o malou fotku v duotónu (`hl-face--round`) od 720 px.
- Přepínač sezóny jako čipy (`hl-chips`) nebo select; „Všechny sezóny“ sčítá kariéru.

Spotřebitel dodává: `scoring.players` z GameStats nebo archivní tabulku.
