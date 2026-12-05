# FactPanel

Redakční zajímavost k zápasu nebo hráči (první gól, stý zápas, hattrick); stojí hned pod Scoreboardem.

- Celá věta česky, jméno hráče jako odkaz na jeho profil, číslo dresu za jménem v `ink-muted`.
- Fotka hráče v duotónu (`hl-duo`), štítek „★ Zajímavost“ (`accent`).
- Časy se uvádí v třetině (třetiny po 15 minutách: GameStats 23:46 = 2. třetina 8:46).
- Max. dva panely na zápas; jinak patří do článku.

Spotřebitel dodává: hráče (jméno, číslo, fotka, odkaz) a text věty bez jména. V datech `matchExtras.notes` jako `{player, text}`.
