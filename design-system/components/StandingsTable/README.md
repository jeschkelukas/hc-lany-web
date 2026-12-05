# StandingsTable

Tabulka soutěže; na stránce Tabulka celá, na úvodní stránce výřez okolo Lán (dva týmy nad, dva pod).

- Sloupce: #, Tým, Z, V, VP, R, PP, P, Skóre, B (body tučně). Volitelně Forma (`hl-form`) jako poslední sloupec od 720 px: nejnovější vlevo a větší (bez rámečku), starší ztlumené, nápověda „← nejnovější“ a legenda.
- Řádek HC Lány: `row-ours` a žlutý proužek vlevo (`accent`).
- Hlavička sticky, první sloupec ukotvený, na mobilu vodorovný scroll uvnitř `hl-table-wrap`.
- Řazení podle sloupců: aktivní sloupec má `aria-sort`.
- Nad tabulkou přepínač sezóny (SeasonSwitcher); archivní ročníky mají sloupce podle starých dat (POŘ, UTK, V, R, P, SKÓRE, BODY); opravené nebo dopočtené řádky mají poznámku pod tabulkou. Víc částí soutěže (základní část, nadstavba) = víc tabulek se zdrojem.

Spotřebitel dodává: `standings.teams` z GameStats (nebo archiv), loga týmů, pokud jsou.
