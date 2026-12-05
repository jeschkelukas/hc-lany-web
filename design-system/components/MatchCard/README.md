# MatchCard

Karta jednoho zápasu v rozpisu, na úvodní stránce a v profilu hráče; celá karta je odkaz na detail zápasu.

Stavy:
- **Nadcházející**: čas výkopu místo skóre (`display`, 26 px), datum v nadtitulku, vpravo dole odpočet („za 13 dní“, „dnes“).
- **Live** (`hl-match--live`): rámeček `live`, štítek LIVE, v nadtitulku třetina, vpravo dole čas v třetině. Třetiny trvají 15 minut.
- **Odehraný**: skóre, štítek V/R/P z pohledu Lán, góly poraženého ztlumené (`hl-goals--dim`), dole třetiny.
- **Odložený**: štítek Odloženo, místo času „–:–“ a poznámka.
- **Mimosoutěžní** (`hl-match--exhibition`): Winter Classic a přátelské zápasy na `surface-band`.

Domácí tým vždy nahoře. HC Lány má žlutou tečku za názvem (`hl-team--ours`) a své logo; soupeři bez loga dostanou iniciály v kruhu. Stadion je standardně Zimní stadion Rakovník.

Spotřebitel dodává: zápas z GameStats (`kickoff`, `home`, `away`, `score`, `live`, `periods`), kolo, odkaz na detail.
