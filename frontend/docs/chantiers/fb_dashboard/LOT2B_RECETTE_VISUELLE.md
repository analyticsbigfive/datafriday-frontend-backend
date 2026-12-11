# Lot 2B : recette visuelle du Dashboard F&B

## Harnais (voie choisie)
Vrai serveur de dev du projet (port 8099, `VUE_APP_API_URL=http://localhost:4999`, `VUE_APP_SUPABASE_URL=http://localhost:54399`,
`VUE_APP_FB_DASHBOARD_MOCK=false`) + Playwright (scratchpad/pw) : session Supabase factice injectee dans le localStorage
(`sb-localhost-auth-token`, JWT exp 2100), toutes les API interceptees (`/me`, `/onboarding/status` role ADMIN, `/spaces`,
`/analytics/fb/dashboard` avec 6 espaces, 12 mois, mois sans cout). `guards.js` non modifie. Scripts : `scratchpad/pw/harness.js`, `shot.js`, `cmp.js`.

## Verifie
- Page rendue sur /analytics/fb en 1440 clair, 1440 sombre, 1024, 390 : pas de scroll horizontal du document, 0 erreur/warning console, 1 appel API au chargement.
- Chart mensuel empile par espace, legende, groupe de donuts, colonne droite, panneau de filtres, KPI.
- Comparaison avec /spaces (Mes Espaces) et l'Analyse (clair et sombre).

## Defauts trouves et corriges
Voir le tableau. Nouveau fichier `src/components/fb-dashboard/fbDashboardTokens.css` (tokens `--fbd-*`, classe `.fbd-surface`, `.fbd-hit`).

## Reste a faire (NON verifie, budget atteint)
- Captures apres correction (`b-*`) non relues visuellement : confirmer rendu des icones KPI (`color: var(...)` sur icones lucide), cartes sombres, barre rouge du titre.
- Scenarios interactifs non joues : clic KPI et changement de rapport, rapport Cout RH/Matiere, toggle cumule, clic segment barre/donut + comptage d'appels, dialogue « Tout afficher », etats chargement/vide/erreur, « n.d. », navigation clavier (Tab, Entree), scroll independant des 3 colonnes.
- Mesure systematique des cibles tactiles (< 40 px) et du contraste AA.
- Le shell de l'application a un scrollWidth de 1800/1440 sur `.v-application__wrap` (existant, hors perimetre, sans scroll visible).
- Les cartes donut sont a 160 px de legende max : scroll interne si plus de 4 lignes.

## Tableau
| Regle de charte ou critere | Avant | Correction | Apres |
|---|---|---|---|
| Cartes comme `.wsl-card` (blanc, bordure #d9e2ec, rayon 18, ombre douce) | KPI rayon 12 bordure 1.5 ; chart/donuts `v-card outlined` ; filtres et barre sans carte | classe `.fbd-surface` partout (KPI, chart, donuts, filtres, barre d'espaces) | coherent avec Analyse et Mes Espaces (a confirmer en capture) |
| Mode sombre : surface du theme | cartes chart/donuts transparentes, KPI #0f172a en dur | `rgb(var(--v-theme-surface))`, bordure #2d3f55 | surface #1f2937 comme Analyse |
| Couleurs en dur -> tokens | ~30 litteraux (#ff3131, #757575, #94a3b8, #5b8def, rgba violet...) | tokens `--fbd-*` + variables de theme Vuetify, couleurs RH/Matiere = secondary/error du theme | 1 seul fichier de couleurs |
| Typographie (tokens `--fs-*`, `--fw-*`) | conforme, mais legendes en xs | legendes donut/espaces en `--fs-sm` | conforme |
| Titres de section de filtres | rouge #ff3131 | gris muet majuscules comme Analyse | aligne |
| Champs de la barre d'espaces | rectangles | `rounded="pill"`, barre rouge sur le titre, badge accent | aligne sur Mes Espaces |
| Contraste AA | badge/lien rouge #ff3131 sur clair, gris #757575 | `--fbd-accent-text` #b71c1c, `--fbd-muted` (72 % on-surface), KPI #047857/#b45309/#1d4ed8 | >= 4.5:1 (calcule, non mesure) |
| Etats focus | 2px #5b8def en dur | `--fbd-focus` (AA) via `:focus-visible` global `.fbd` | uniforme |
| Cibles tactiles >= 40 px | puces legende ~24 px, lignes donut ~24 px, boutons texte ~24 px | zone de clic etendue (`.fbd-hit`) et `min-height: 40px` (lignes donut, dialogue, sections, titre, reset, Tout afficher, refresh) | 40 px (non mesure) |
| Textes non coupes | `overflow-wrap:anywhere` | inchange (verifie sur un nom d'espace tres long) | OK |
| Specs | - | `fbDashboardFilters` 6/6, `fbDashboardCharts` 15/15 via scripts/test-serial.sh | vertes |

## Captures (dossier /private/tmp/claude-502/-Users-bigfiveabidjan-Projets-datafriday/a8de0768-120e-478a-8eab-d08db82254d8/scratchpad/fbd/)
Avant : a-1440-clair.png, a-1440-sombre.png, a-1024.png, a-390.png
Apres : b-1440-clair.png, b-1440-sombre.png, b-1024.png, b-390.png
Reference : ref-spaces.png, ref-analyse.png, ref-spaces-dark.png, ref-analyse-dark.png
