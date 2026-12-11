# Passation lot 1d (périmètre de ventes unique)

## Fait
- Périmètre unique : `backend/src/features/fb-dashboard/fb-scoped-sales.sql.ts` (CTE `evs` + `dedup`, jointure Event.id, conteneurs exclus, sans fenêtre horaire ni PdV). Utilisé par `fb-revenue.sql.ts` et `fb-article-sales.sql.ts` (quantités par event et article, produits non mappés conservés).
- Clés de cache versionnées : ventes `fb:sales:...:v2`, dashboard `fb-dashboard:v2:...`.
- EXPLAIN résumé en tête de `fb-revenue.sql.ts` et `fb-article-sales.sql.ts` (index sur l'agrégat, aucun Seq Scan).
- Constat B : pas un bug. costHr null avec filtre = aucun event filtré n'a de ligne de staff (Concert : 0 ligne sur 135 events). Specs ajoutés : `fb-event-filter.parity.spec.ts`, `fb-scoped-sales.sql.spec.ts`.
- README du chantier mis à jour (décision Q12, écart avec l'Analyse, résultats de l'essai).

## Résultats (base locale, 61 appels, 0 échec)
- Répartitions type et catégorie : 813 245,68 avant, 817 132,41 après (= CA).
- Coût matière : 156 429,42 avant, 157 364,43 après. Coût RH inchangé : 82 364,99.
- Pire froid : 1,1 s / 295 requêtes avant, 595 ms / 173 requêtes après. Cache : 2 ms.
- 403 sans permission, 401 sans jeton. tsc propre. 13 specs passés un par un.

## Reste
- Frontend à reprendre. Questions Bertrand 1 à 11 et 13 à 17.
- Script d'essai : scratchpad `fbrun2.js` (hors dépôt). `dist/` du worktree reconstruit.
