# Dashboard F&B multi-espaces (chantier fb_dashboard)

Statut : backend implémenté et testé (essai bout en bout du 2026-12-11, voir section 6). Rien n'est commité ni déployé. Le frontend reste à reprendre de la branche frontend.
Documents du lot 0 : `LOT0_DONNEES.md`, `LOT0A_CA_SOURCE.md`, `LOT0B_COUTS_DIMENSIONS.md`.

## 1. But

Un tableau de bord F&B qui agrège plusieurs espaces : CA HT, coût matière et coût RH par mois et par espace, répartitions (type, catégorie, marque, industriel, fournisseur) et filtres d'events.

- Route frontend : `/analytics/fb`.
- Endpoint : `GET /analytics/fb/dashboard` (`backend/src/features/fb-dashboard/fb-dashboard.controller.ts`).
- Permission : `analytics.fb.view`, réservée à ADMIN pour l'instant. Les rôles métier ne la reçoivent pas encore (voir question 16).

## 2. Architecture

1. Backend `backend/src/features/fb-dashboard/` : controller, service (cache Redis 120 s, clé par tenant, espaces et filtres), scope (espaces autorisés via `SpaceAccessService`, intersection avec le filtre demandé).
2. Ports (`fb-dashboard.ports.ts`) : KPI, série mensuelle, dimensions, facettes, coûts, périmètre articles. Une implémentation par port.
3. Sources SQL : CA depuis `SpaceRevenueMinuteItemAgg` (`fb-revenue.sql.ts`), ventes par event et par article (`fb-article-sales.sql.ts`), les deux sur les mêmes CTE (`fb-scoped-sales.sql.ts`), facettes d'events depuis `Event` (`fb-facets.sql.ts`).
4. Coûts : matière au coût à la date de l'event (`fb-priced-sales.service.ts`), RH depuis `EventStaffLine` (`fb-hr-cost.service.ts`), fusion dans `fb-costs.service.ts`.
5. Dimensions article en cache Redis (`fb-dimension-map.service.ts`, TTL 10 min), répartitions calculées en pur (`fb-distribution.compute.ts`).
6. Frontend `fb-dashboard` (page, composables, mock activé par `VUE_APP_FB_DASHBOARD_MOCK`) : absent de ce worktree à la rédaction, à reprendre de la branche frontend.

## 3. Décisions prises provisoirement

Chaque décision est isolée dans un fichier pour être changée sans toucher au reste.

| Sujet | Choix provisoire | Emplacement |
|---|---|---|
| Mois de rattachement | Mois de l'event (`eventStartDate ?? eventDate`), fuseau de l'espace, partout (CA, billets, facettes, RH) | `fb-event-month.util.ts`, `fb-event-month.sql.ts`, `fb-revenue-filters.ts` |
| Coût matière | `MenuItem.totalCost` (coût de fournée) x quantité vendue, coût de l'event (as-of, repli sur le coût courant). Convention de l'Analyse | `fb-cost-convention.ts` (`unitCostOf`), `fb-priced-sales.service.ts`, `fb-material-cost.aggregate.ts` |
| Coût RH | Lignes `EventStaffLine` activées (taux x durée), responsable de zone inclus | `fb-hr-convention.ts` (`FB_HR_COST_BASIS`, `FB_HR_INCLUDE_ZONE_MANAGER`), `fb-hr-zone-manager.util.ts`, `fb-hr-cost.aggregate.ts` |
| Event sans staffing | `null` (non renseigné), jamais 0 | `fb-hr-convention.ts` (`hasStaffingData`), `fb-hr-cost.aggregate.ts` |
| Coût inconnu | `null`, jamais 0 fabriqué. Ventes sans coût comptées à part | `fb-cost-convention.ts`, `fb-material-cost.aggregate.ts` |
| Industriel et marque | En CA HT, ventilés comme l'Analyse | `fb-distribution.compute.ts` (commentaire Q6) |
| Parts fournisseur | Parts au prix courant appliquées au coût de l'event | `fb-dimension-map.service.ts` |
| Combo | Coût ventilé sur les enfants pour les répartitions | `fb-distribution.compute.ts` (commentaire Q8) |
| Filtre marque, industriel, fournisseur | Retient les articles qui contiennent la valeur, CA entier compté | `fb-article-scope.resolve.ts` |
| Events non classés | Omis des facettes, gardés dans les totaux | `fb-facets.sql.ts` |
| Type d'espace | `Space.spaceType` (filtre `spaceTypes`) | `fb-dashboard.scope.service.ts` |
| Périmètre des ventes | Un seul périmètre pour CA, quantités, coûts matière et répartitions : jointure sur `Event.id` (`weezeventEventId`), dédup, conteneurs exclus, sans fenêtre horaire ni périmètre de PdV. Remplace la question 12 | `fb-scoped-sales.sql.ts` |
| Ventes non mappées | CA compté dans le total, répartition en « Non renseigné » | `fb-dimension-map.types.ts` (`FB_UNSET_LABEL`) |
| Permission | `analytics.fb.view`, ADMIN seul | `core/rbac/permission-catalog.ts`, `fb-dashboard.controller.ts` |

## 4. Questions pour Bertrand

Chaque question est suivie de la recommandation de l'équipe. Rien n'est décidé sans sa réponse.

1. **Coût d'un article : la fournée ou la pièce ?** Aujourd'hui on multiplie le coût de la fournée par la quantité vendue (comme l'Analyse). Si une recette fait plusieurs pièces, le coût par pièce donne un chiffre plus bas.
   Recommandation : garder la fournée pour que le dashboard et l'Analyse donnent le même chiffre, puis décider si l'Analyse change aussi.
2. **Quel mois pour un event qui passe minuit ou dure plusieurs jours ?**
   Recommandation : le mois de début (`eventStartDate`, sinon `eventDate`), dans le fuseau de l'espace, partout.
3. **Coût RH : prévu (figé à la génération) ou ajusté (lignes activées) ?**
   Recommandation : ajusté. C'est le seul coût disponible par event passé.
4. **Inclure le coût du responsable de zone dans le coût RH ?**
   Recommandation : oui, comme l'écran RH. Le total par espace actuel l'omet.
5. **Event sans aucune ligne de staffing : « non renseigné » ou 0 ?**
   Recommandation : « non renseigné ». Un 0 ferait croire que l'event n'a rien coûté.
6. **Industriel et marque : en chiffre d'affaires HT ou en coût matière ?**
   Recommandation : en CA HT, comme l'Analyse. Le fournisseur reste en coût.
7. **Parts fournisseur : prix d'aujourd'hui ou prix du jour de l'event ?**
   Recommandation : prix d'aujourd'hui, avec une mention sur le dashboard. Le prix daté est plus lourd à calculer.
8. **Un combo garde-t-il son coût, ou le répartit-on sur ses articles ?**
   Recommandation : répartir sur les articles enfants pour les répartitions fournisseur et industriel. L'Analyse ne le fait pas, donc les totaux peuvent différer.
9. **Vente sur un article sans mapping ou sans coût : hors chiffres, ou ligne « Non renseigné » ?**
   Recommandation : compter le CA dans le total, afficher en « Non renseigné » dans les répartitions, et ne jamais mettre de coût à 0.
10. **Events sans catégorie ni type : on les montre ou on les cache ?**
    Recommandation : les garder dans les totaux, et ne les retirer que des filtres par catégorie.
11. **Billets : même calcul que la liste des espaces ?**
    Recommandation : oui, billets scannés sinon vendus, sur les events passés avec des ventes.
12. **Décidé (2026-12-11) : un seul périmètre de ventes, celui du CA.** Jointure sur `Event.id`, dédup, events conteneurs exclus, sans fenêtre horaire ni périmètre de PdV, pour le CA, les quantités, les coûts matière et les répartitions. La somme des répartitions type et catégorie égale donc le CA, coût matière compris.
    Conséquence : le dashboard peut différer de l'écran Analyse, qui applique la fenêtre horaire et le périmètre de PdV. Écart mesuré sur le jeu local : coût matière 156 429,42 avant, 157 364,43 après.
13. **« Type d'espace » : type de l'espace (Stade, Arena) ou type de point de vente (merch, F&B) ?**
    Recommandation : type de l'espace. Le type de point de vente sert déjà à séparer merch et F&B ailleurs, à décider si on le garde aussi ici.
14. **Deuxième liste déroulante « Multichoice » : c'est le choix des espaces ?**
    Proposition : oui, multi-sélection des espaces, dans la limite des espaces autorisés. A confirmer.
15. **Que fait le bouton « + » ?**
    Pas encore de recommandation. A cadrer avant de coder.
16. **Qui voit le dashboard ?**
    Recommandation : nouveau code `analytics.fb.view`, accordé à Analyste F&B et Achat F&B, ADMIN par défaut. Les rôles personnalisés doivent être cochés à la main. Faut-il aussi masquer les montants financiers (`stats.financial.view`) ?
17. **Période par défaut : année civile en cours ou saison ?**
    Proposition : année civile en cours, la saison se choisit dans le filtre. A confirmer.

## 5. Écarts et limites connus

- **Écart possible avec l'écran Analyse** : le dashboard n'applique ni fenêtre horaire ni périmètre de PdV (décision question 12). Une vente hors fenêtre de l'event ou hors PdV du Space Menu est comptée ici et pas dans l'Analyse.
- **Coût RH null avec un filtre d'event** : normal quand aucun event filtré n'a de ligne de staff (ex. catégorie Concert : 0 ligne sur 135 events). Ce n'est pas un bug, `null` signifie « non renseigné ».
- **Deux agrégats** : `SpaceRevenueMinuteAgg` n'applique pas le filtre de statut `V`, `SpaceRevenueMinuteItemAgg` oui. Les totaux peuvent différer.
- **Lignes jumelles** : le CA est dédupliqué par `MAX` par minute. A vérifier en base avant de sommer.
- **Parts fournisseur au prix courant** : le montant suit le coût de l'event, les parts suivent les recettes actuelles.
- **RH** : un event sans génération de staffing n'a pas de coût réel (pas de génération automatique). Le responsable de zone n'est pas stocké, il est recalculé avec les réglages actuels.
- **Passation 1b-ii** : périmée. Coût RH, dimensions, périmètre articles et câblage sont implémentés et testés.
- **Frontend** : absent de ce worktree. La permission n'est accordée qu'à ADMIN.
- **Performance** : agrégat minute coûteux sur les longues périodes multi-espaces. Cache de 120 s pour la réponse, 10 min pour les dimensions. EXPLAIN fait pour le CA et pour les ventes par article (base locale, `begin read only`, index sur l'agrégat, aucun Seq Scan).
- **Totaux fournisseur et Analyse** : les totaux peuvent diverger à cause des combos et des bases de coût.

## 6. Comment tester

- Specs (tous passent, lancés un par un le 2026-12-11) : `fb-assemble`, `fb-costs.merge`, `fb-distribution.compute`, `fb-hr-cost.aggregate`, `fb-material-cost.aggregate`, `fb-revenue-filters`, `fb-article-scope.resolve`, `fb-dashboard.scope.service`, `fb-dimension-map.build`, `fb-event-month.sql`, `fb-scoped-sales.sql` (périmètre unique CA et quantités), `fb-event-filter.parity` (filtres d'event identiques partout), `dto/fb-dashboard.query.dto`.
- Lancer un seul fichier à la fois, jamais un dossier : `scripts/test-serial.sh backend src/features/fb-dashboard/<fichier>.spec.ts`, avec plus de 1 Go de RAM libre.
- Démarrage : vérifier que le backend démarre localement et que `/docs-json` répond avant déploiement.
- Mock frontend : `VUE_APP_FB_DASHBOARD_MOCK` (sur la branche frontend).
- Base : EXPLAIN sur la base locale uniquement, en `begin read only`, sans `SET` de session ni prod.
- Test manuel : se connecter en ADMIN, ouvrir `/analytics/fb`, comparer un event avec l'écran Analyse (question 12).

### Essai bout en bout (2026-12-11, base locale, AppModule réel via `app.inject`)

- Démarrage réel sans cycle de modules (environ 0,6 s, DI complète).
- Batterie de cohérence sur 61 appels (tous espaces, chaque espace, catégories, types, sous-catégories d'event, types d'espace, filtres article, marque, industriel, fournisseur, combinaison) : 0 échec. Somme des répartitions type et catégorie = CA (« Non renseigné » inclus), somme mensuelle = total, net = CA moins coût, un filtre n'augmente jamais CA ni coûts.
- Avant l'alignement : répartitions 813 245,68 contre 817 132,41 de CA (écart 3 886,73, espace Le Mans FC). Après : 817 132,41 partout.
- Pires temps à froid : 1,1 s et 295 requêtes avant ; 595 ms et 173 requêtes après (cache Redis ventes vide). En cache : 2 ms.
- Étanchéité par espace : un utilisateur limité ne voit que ses espaces (CA 305 772,80 contre 817 132,41), un id hors périmètre dans `spaceIds` donne 0.
- Sécurité : 403 sans la permission `analytics.fb.view`, 401 sans jeton valide.

## 7. Résumé

1. Dashboard F&B multi-espaces : route `/analytics/fb`, endpoint `GET /analytics/fb/dashboard`, permission `analytics.fb.view` (ADMIN seul).
2. Le backend (`backend/src/features/fb-dashboard/`) est implémenté et testé : CA, coûts matière et RH, répartitions et facettes, sur un périmètre de ventes unique.
3. Les choix provisoires (mois de l'event, coût de fournée, RH ajusté avec responsable de zone, « non renseigné » plutôt que 0) sont isolés dans des fichiers dédiés.
4. Seize questions attendent encore Bertrand, chacune avec la recommandation de l'équipe. La question 12 est tranchée (périmètre unique, celui du CA).
5. Rien n'est commité, poussé ni déployé. Seul le frontend reste à reprendre.
