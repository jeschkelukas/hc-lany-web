# Badge

Štítky stavů a výsledků; vždy nesou písmeno nebo slovo, nikdy jen barvu. Bílé písmo na výplni má v obou režimech aspoň 4,5:1 (tabulka v brand booku).

- `hl-badge--live` (`live` / `on-live`): jen u právě hraného zápasu, s pulzující tečkou (vypnutá při `prefers-reduced-motion`).
- `hl-result--w|d|l` (`win`, `draw`, `loss` / `on-result`): V výhra, R remíza, P prohra; PP a SN (prodloužení, nájezdy) mají barvu podle výsledku pro Lány.
- `hl-form`: posledních pět zápasů zleva od nejstaršího; přidej `aria-label` s celou formou.
- `hl-badge--accent`: štítek „★ Zajímavost“ a jiné redakční zvýraznění.
- `hl-badge--outline`: neutrální metadata (pozice, Mimosoutěžní, Odloženo).

Výsledek se vždy počítá z pohledu HC Lány, i na stránce soupeře.
