# Lot 2C : scenarios interactifs (Playwright)

Harnais : scratchpad/pw (harness.js, lib.js, x1..x13.js), dev server du projet sur 8099 (arrete, PID exacts). Captures : /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-*.png.

## Tableau des 12 scenarios
| # | Scenario | Resultat | Capture |
|---|---|---|---|
| 1 | Clic sur les 4 KPI (titre, series, Cout RH+Matiere empile, KPI actif) | PASS | /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-1-kpi0..3.png |
| 2 | Toggle CA cumule et retour | PASS | /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-2-cumul.png |
| 3 | Dropdown de rapport | FAIL corrige (le KPI marque ne suivait pas) | /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-3-menu.png |
| 4 | Clic segment de barre / legende, 2e clic retire | FAIL corrige (segment : toujours le 1er espace) ; legende PASS | /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-4-legend.png |
| 5 | Segments de donut (5 dimensions), 1 appel, derniere requete gagne | PASS (3 clics rapides = 1 appel ; annulation en vol : seule la derniere reponse est retenue, requestfailed non observable par le harnais) | /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-5-donut-type.png |
| 6 | Tout afficher : dialogue, ligne, Echap, focus | FAIL corrige (focus perdu, dialogue demonte pendant le rechargement) | /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-6-dialog.png, s-6-dialog-after.png |
| 7 | Panneau de filtres + URL + rechargement | FAIL corrige (puces affichees avec des ids apres rechargement) | /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-7-filters.png |
| 8 | Barre Mes Espaces (recherche, types, espaces, refresh, compteur) | FAIL corrige (menus reduits au perimetre filtre) | /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-8-espaces.png, s-8-toolbar.png |
| 9 | Chargement, vide, erreur + Reessayer, valeurs null | FAIL corrige (N/D, "Aucun resultat", "0 elements" pendant le chargement) ; vide, erreur, retry, n.d. PASS | /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-9-loading.png, s-9-empty.png, s-9-error.png, s-9-nullnet.png |
| 10 | Clavier (Tab, Entree, Espace, focus visible) | PASS (ordre logique, outline 2px partout ; segments de barre non focalisables, remplaces par les puces de legende et le tableau lecteur d'ecran) | aucune |
| 11 | Scroll independant des 3 colonnes, 390 px | PASS (1440 : 3 colonnes scrollent seules ; 390 : 1 colonne, pas de scroll horizontal) | /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/s-11-center-scrolled.png, s-11-right-scrolled.png, s-11-390.png |
| 12 | Console sans erreur ni warning Vue | PASS (0 warning ; seules erreurs : le 500 volontaire du scenario erreur) | |

## Defauts corriges
- FbMainChartBody : le clic prenait elements[0] du mode tooltip « index » donc toujours le 1er espace ; maintenant segment sous le pointeur (nearest + intersect).
- FbMainChartArea + FbDashboardPage + useFbMonthlySeries (kpiForReport) : le menu de rapport met aussi a jour le KPI marque.
- FbDonutCard : dialogue sorti du v-else (survit au rechargement), focus rendu a « Tout afficher » a la fermeture.
- useFbFilterLabels : Map reactive (puces avec libelles apres rechargement de la page).
- useFbKnownItems (nouveau) + FbSpacesToolbar : menus Types et Espaces gardent les elements deja vus.
- Premier chargement : squelettes KPI, facettes (prop pending de FbFiltersPanel), compteur d'espaces et sous-titres de donuts masques.

## Restants / reserves
- Apres les derniers correctifs de chargement (pending, error), seul le scenario 9 chargement a ete rejoue ; pas de recette complete finale.
- Apres filtre d'un espace, la legende du chart ne liste que cet espace (comportement de l'API, qui filtre aussi data.spaces).
- Puces de filtre sans prefixe de dimension (Coca-Cola industriel ou marque indistincts).
- Le menu de rapport ne rend pas le focus au bouton titre apres selection au clavier.
- Layout qui saute de ~40 px a l'apparition du bandeau d'erreur.
- Specs : fbDashboardFilters 8/8, fbDashboardCharts 16/16 (test-serial.sh).
