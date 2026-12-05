# Timeline

Průběh zápasu po třetinách (karta „Průběh“ v detailu zápasu): každý gól s časem v třetině, střelcem, asistencemi a průběžným skóre.

- Časy přepočítej na čas v třetině (15 minut): GameStats 16:53 = 2. třetina 1:53.
- Góly HC Lány mají podklad `row-ours` a fotku střelce v duotónu; soupeři bez fotky.
- Všechna jména (i soupeřů) jsou odkazy na profil hráče na webu, u soupeřů na GameStats.
- Hlavička třetiny (`surface-sunken`) nese skóre třetiny.
- Vyloučení GameStats neposkytuje; ruční počet vyloučení patří do Scoreboardu („Vyloučení 0:2“).

Spotřebitel dodává: `events` z GameStats (`time`, `period`, `team`, `scorer`, `assists`, `score`) a mapu jméno → fotka/odkaz.
