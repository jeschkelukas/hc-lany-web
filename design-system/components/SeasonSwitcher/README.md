# SeasonSwitcher

Přepínač sezóny a filtrů; všude, kde jsou data po sezónách (tabulka, bodování, rozpis, profil hráče, Minulé sezóny). Select má čistou chevron šipku; vedle něj odkaz „Minulé sezóny“.

- Select (`hl-season`) pro dlouhý seznam ročníků od 2006/07; 2020/21 v seznamu chybí (neodehrála se).
- Čipy (`hl-chips`, `aria-pressed`) pro krátké filtry: Vše, Odehrané, Nadcházející, Mimosoutěžní (bez Doma/Venku – všechno se hraje v Rakovníku); vodorovně posuvné.
- Výběr se propisuje do URL (`/tabulka/2022-23/`), aby šel sdílet; v Astru jako samostatné statické stránky, ne klientský filtr.
