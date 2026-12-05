# SiteHeader

Hlavička webu: logo, hlavní navigace, trikolóra ze znaku a volitelný pruh posledních výsledků. Je to web, ne aplikace: žádná spodní lišta.

- Od 900 px plná navigace (`hl-nav`), aktivní položka je žlutá pilulka (`accent`).
- Pod 900 px tlačítko „Menu“ (`hl-menu-btn`) otevírá celoplošný seznam (`hl-drawer`) s velkými položkami; u Zápasů a Tabulky krátký kontext (příští zápas, pořadí).
- Pod lištou vždy `hl-tricolor` (bílá, `crest-red`, `jersey-blue`), jediné místo, kde se objevuje červená ze znaku mimo stavy.
- `hl-ticker` jen na úvodní stránce a v sekci Zápasy; vodorovně posuvný, nejnovější vlevo s popiskem „Naposledy“, oddělovače, malé štítky.
- Hlavička je sticky (`top: env(safe-area-inset-top)`), na mobilu se při scrollu dolů může schovat.

Položky menu: Zápasy, Tabulka, Statistiky, Soupiska, Aktuality, Galerie, O klubu (historie, výbor, dokumenty, zápisy, partneři, kontakt). Na úvod vede logo s názvem (na úvodu `aria-current="page"`). Pod 900 px tlačítko „Menu“.
