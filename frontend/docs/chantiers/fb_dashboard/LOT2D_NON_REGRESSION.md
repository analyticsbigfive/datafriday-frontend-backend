# Lot 2D : non regression

Etat : termine. Dev server 8099 arrete (PID exact), harnais Playwright scratchpad/pw (r1..r13.js, d2.js, d3.js), captures r-*.png dans scratchpad/fbd/.

## Corrections
1. Legende apres filtre d'espace : FbMainChartArea utilise useFbKnownItems ; FbMainChartLegend recoit tous les espaces vus (ordre de premiere apparition), les non filtres sont attenues (texte muted, pastille 45 %, aria-pressed=false + mention « hors du filtre actuel ») mais cliquables ; couleurs inchangees (registre useFbSpaceColors).
2. Puces : prefixe de dimension (composables/fb-dashboard/fbDashboardChipLabels.js, cles i18n fbdChip*, FR et EN), ellipsis a 260 px + infobulle du texte complet.
3. Menu de rapport : focus rendu au bouton titre a la fermeture (selection, Echap).
4. Bandeau d'erreur : superpose (fixe en bas, centre), plus de saut de mise en page (.fbd-cols reste a top 266 / h 622).
Note : la classe des puces de filtre est fbc-fchip (evite la collision avec .fbc-chip de la legende).

## Tests
fbDashboardFilters 11/11 (chipText, couverture des 10 cles, legende filtree), fbDashboardCharts 16/16 (test-serial.sh, un fichier a la fois).

## 12 scenarios (code final)
| # | Scenario | Resultat |
|---|---|---|
| 1 | 4 KPI | PASS |
| 2 | CA cumule et retour | PASS |
| 3 | Dropdown de rapport (+ focus rendu) | PASS |
| 4 | Segment de barre / legende (reactivation apres filtre) | PASS |
| 5 | Segments de donut, 1 appel, derniere requete | PASS |
| 6 | Tout afficher, Echap, focus | PASS |
| 7 | Filtres + URL + rechargement (puces avec prefixe) | PASS |
| 8 | Barre Mes Espaces | PASS |
| 9 | Chargement, vide, erreur + Reessayer, null | PASS |
| 10 | Clavier | PASS |
| 11 | Scroll 3 colonnes, 390 px | PASS |
| 12 | Console | PASS (seul le 500 volontaire) |

Largeurs : 1440 clair, 1440 sombre, 1024, 390 : scrollWidth du document = innerWidth, console vide.
