# Dashboard F&B multi-espaces : Lot 0 données (lecture seule)

Statut : PARTIEL (relevé arrêté au seuil de contexte). La section 4 (EXPLAIN) et les facettes d'events / dimensions d'espace sont À FAIRE.
Chemins relatifs à `backend/` sauf mention contraire.

## 1. Source agrégée du CA mensuel

Recommandation : `SpaceRevenueMinuteItemAgg` (grain minute x event x location x merchant x spaceElement x article, `prisma/schema.prisma:3117`). C'est la seule table qui porte l'article ET le shop ET l'event. Mois = `date_trunc('month', minute AT TIME ZONE space.timezone)`.

État réel vérifié dans le code :
- Écriture : `src/features/aggregation/event-aggregation.queries.ts:135-184`. `weezeventEventId` = `Event.id` DataFriday (param `i.eventId`, l.146). Filtre `status = 'V'` et `deletedAt IS NULL` (l.166-167).
- CA HT : `lineRevenueHtSql` (`src/shared/sales/line-revenue.queries.ts:35-44`) : paiements Weezevent (`amount - amount_vat`, centimes /100) si la clé `payments` existe, sinon `(unitPrice*qty - reduction)/(1+vat/100)`. La TVA est donc déjà retirée dans l'agrégat. Une ligne menu avec `payments: []` vaut 0.
- DIVERGENCE : `SpaceRevenueMinuteAgg` (l.88-132) n'a PAS le filtre `status = 'V'`, `ItemAgg` l'a. Les totaux peuvent différer. `Event.revenue` (rollup, `src/features/aggregation/event-rollup.service.ts:26-33`) lit `SpaceRevenueMinuteAgg` filtré par `integrationId IN (intégrations de l'espace)`.
- `SpaceProductRevenueDailyAgg` (`schema.prisma:3151`) : ni event ni shop, sans filtre `status` (`event-aggregation.queries.ts:288-292`). A écarter.
- `spaceElementId` : renseigné par LEFT JOIN `WeezeventLocationShopMapping` (l.160-161). NULL = PdV non mappé, ventes conservées et affichées "Non mappées" (décision JLH 2026-08-24, `src/features/spaces/services/space-sales-scope.service.ts:255-257`).
- Isolation par intégration : le writer scope par intégration (BUG-384-02, `event-aggregation.queries.ts:45-55`). Le LECTEUR timeline/cost-tracking ne filtre PAS sur `integrationId` (`src/features/spaces/event-timeline-window.sql.ts:39-48` : fenêtre + `weezeventEventId IN (eventId, tagId)` seulement si tagId non nul). Pollution résiduelle possible pour un event sans tagId.
- Doublons inter-writers : le CTE `dedup` (BUG-130-01, même fichier l.50-67) prend `MAX` par minute pour éliminer les lignes jumelles (ancien writer space-aggregation retiré le 2026-10-09). A vérifier en base avant de sommer en direct.
- Filtre event : fenêtre `[windowStart, windowEnd)` par event (`resolveEventSalesScope`, `space-sales-scope.service.ts:80-237`), events conteneurs de saison exclus (> 2 jours, l.181-225). Pour un dashboard à dates libres, voie simple : `weezeventEventId = Event.id` joint à `Event` (spaceId, catégorie, type, date), sans fenêtre.
- Précédent multi-espaces : `revenueBySpace` (`src/features/spaces/services/space-revenue-summary.queries.ts:33-49`) lit `SpaceRevenueMinuteAgg` avec `spaceId IN (...)`, sans scope intégration. Billets : `ticketsBySpace` (l.57-69) = `COALESCE(ticketsScanned, ticketsSold, 0)` des events passés avec CA ou transactions > 0.
- `frontend/docs/modules/02_ANALYSE.md` est périmé sur ces points : se fier au code.

Requête candidate (CA mensuel par espace, non exécutée) :
```sql
SELECT ia."spaceId", date_trunc('month', ia."minute" AT TIME ZONE sp."timezone") AS month,
       SUM(ia."revenueHt") AS revenue_ht
FROM "SpaceRevenueMinuteItemAgg" ia
JOIN "Event" e ON e."id" = ia."weezeventEventId" AND e."tenantId" = ia."tenantId"
JOIN "Space" sp ON sp."id" = ia."spaceId"
WHERE ia."tenantId" = $1 AND ia."spaceId" = ANY($2)
  AND e."eventDate" >= $3 AND e."eventDate" < $4
GROUP BY 1, 2;
```
(rattachement au mois : minute ou date de l'event, voir questions.)

## 2. Coût matière et coût RH par mois et par espace

### Coût matière
- Analyse aujourd'hui : coût = `MenuItem.totalCost x quantité vendue` (coût de FOURNEE, pas par pièce), via `menuItemCostMap` (`MIN(totalCost)` par article, RPC `backend/supabase/migrations/20260921190000_shop_details_rpc_single_pass.sql:247-261`) et `makeCostFor` (`frontend/src/utils/eventCostLookup.js`), sommé dans `frontend/src/composables/useMetricsCalculator.js`.
- Incohérence documentée : Menu Item et `StockCostResolverService` divisent par `numberOfPiecesRecipe` (`src/features/analyse/stock-cost-resolver.service.ts:102-107`), pas Analyse (`frontend/docs/chantiers/cost_tracking/PLAN.md:36,182`). Décision requise.
- Coût à la date de l'event : `CostTrackingAsOfService.costsAsOfMany` (`src/features/cost-tracking/services/cost-tracking-as-of.service.ts:60-73`), instant de référence = ouverture des portes sinon minuit local ; snapshots `MenuItemCostSnapshot` (`totalCost`, `numberOfPieces`, `costPerPiece`), repli `baseline` puis coût courant (`src/features/analyse/event-costs.service.ts:77-88`).
- Algorithme proposé : (1) quantités par (event, article) depuis `ItemAgg` joint `WeezeventProductMapping` -> `menuItemId` ; (2) coût as-of par event via `costsAsOfMany`, un lot par espace ; (3) coût = qty x coût unitaire (fournée ou pièce selon décision) ; (4) rattacher au mois de l'event ; (5) cache Redis comme `src/features/cost-tracking/services/cost-tracking-revenue.service.ts` (TTL 3600 passé / 300 live ; plafond 100 events par lecture, à traiter par lots).
- Combos : ventilation par `comboWeights` / `comboChildren` (`article-dimensions.service.ts:155-168`) ; un menu consomme chaque enfant en entier (quantity).

### Coût RH
- Table `EventStaffLine` (`schema.prisma:778`) : `hourlyRate`, `startTime`, `endTime`, `enabled`. Coût ajusté = somme des lignes `enabled` de `hourlyRate x max(heures,0)` (`src/features/staffing/staffing-calculator.service.ts:412-415`) ; agrégat existant par espace : `StaffingService.costsBySpace` (`src/features/staffing/staffing.service.ts:267-309`), en mémoire, SANS coût des responsables de zone.
- Coût RZ non persisté : recalculé à la volée (`staffing.service.ts:131-147`, CEIL(front/ratio) x taux x amplitude, avec réglages COURANTS).
- Coût prédit : `ElementPerformance.staffCost` est par (config, élément), pas par event : inutilisable comme coût mensuel par event.
- Les lignes n'existent que si `POST /events/:id/staffing/generate` a été lancé (`staffing.controller.ts:72`).
- SQL proposé (non exécuté) : `SUM(l."hourlyRate" * GREATEST(EXTRACT(EPOCH FROM (l."endTime" - l."startTime"))/3600, 0))` sur `EventStaffLine l JOIN "Event" e ON e.id = l."eventId"` avec `l.enabled`, groupé par `e."spaceId"` et mois de l'event.

## 3. Industriel, marque, fournisseur par article
- `ArticleDimensionsService.getDimensions` (`src/features/analyse/article-dimensions.service.ts:79-173`) : marque = `MenuItem.brand`, industriel = parts au prorata du coût de recette (`industrialSharesOf`, `recipe-breakdown.ts:110-123`), coût fournisseur par unité = `supplierCostsPerUnit` (divisé par `numberOfPiecesRecipe`, l.84-102). Recette COURANTE (pas as-of).
- A grande échelle : ne pas résoudre ligne à ligne. Calculer une fois par article (la méthode fonctionne sans `spaceId`, donc tout le tenant) la table `article -> {brand, industrialShares[], supplierCosts[]}`, la mettre en cache Redis (invalidée sur modification de recette/prix), puis joindre en mémoire aux quantités (event, article). Coût fournisseur = qty x `supplierCosts[i].unitCost`.
- Piste historique : `cost-tracking-supplier-share.service.ts` + `readRecipesForPeriodMany` donnent les parts fournisseur par version de recette (as-of) ; plus lourd.
- Incohérence : somme des `supplierCosts` = coût par pièce, alors que le KPI Analyse utilise la fournée.

## 4. EXPLAIN : A FAIRE
Non exécutés (aucune requête lancée sur la base). Pistes : base locale (`backend/.env`), `BEGIN READ ONLY; EXPLAIN (ANALYZE, BUFFERS) ...; ROLLBACK;`, jamais de SET de session ni de prod. Candidates : (a) CA mensuel section 1 ; (b) quantités par (event, article) avec jointure `WeezeventProductMapping` ; (c) coût RH section 2. Index existants sur ItemAgg : `(tenantId, spaceId, weezeventEventId, minute)`, `(tenantId, spaceId, spaceElementId, minute)`, `(tenantId, spaceId, integrationId)` ; aucun index `(tenantId, minute)` seul, à surveiller pour une période multi-espaces.

## 5. Permissions
- `nav.analytics.fb` existe dans le catalogue (`src/core/rbac/permission-catalog.ts:32`) et dans `frontend/src/constants/navigation.js:28` (`route: null`, entrée désactivée). Aucun rôle métier de `SYSTEM_ROLES` ne le liste : seul ADMIN l'a via `ALL_CODES`.
- Les endpoints Analyse utilisent `front.fb.analyse` (`src/features/analyse/analyse.controller.ts`). `stats.financial.view` masque les chiffres financiers.
- Ajouter `analytics.fb.view` : une entrée dans `SYSTEM_PERMISSIONS`, puis l'ajouter aux rôles voulus dans `SYSTEM_ROLES` (Analyste F&B, Achat F&B ; ADMIN par `ALL_CODES`). Sync : `RbacCatalogSyncService.onApplicationBootstrap` (`src/core/rbac/rbac-catalog-sync.service.ts:28-49`) appelle `ensureSystemPermissionCatalog`, qui crée le code et ne l'accorde aux rôles existants que s'il est NEUF (additif, idempotent). Mettre à jour `permission-catalog.spec.ts` (non lancé ici). Décision : nouveau code ou réutilisation de `nav.analytics.fb` / `front.fb.analyse`.
- Restriction aux espaces : `SpaceAccessService.getAccessibleSpaceIds(user)` renvoie `'ALL'` ou une liste (`src/core/auth/space-access.service.ts:29-36`), `hasFullAccess` (l.21). Patron : `AnalyseService.getEventKpis` (`analyse.service.ts:98-111`), liste vide => `AND false`. Appliquer `spaceId = ANY(accessibles)` partout, facettes d'events comprises.

## 6. Risques et questions ouvertes
Risques : divergence `SpaceRevenueMinuteAgg` / `ItemAgg` (filtre statut) ; lecteur sans filtre intégration ; lignes jumelles historiques ; PdV non mappés (`spaceElementId` NULL) ; events conteneurs de saison (> 2 jours) ; coût RH absent pour les events sans staffing généré ; RZ non persisté ; coût matière non historisé pour les articles sans snapshot (repli coût courant) ; produits non mappés exclus par le JOIN (CA hors répartitions) ; perf multi-espaces sur longues périodes.

Questions (aucune règle inventée) :
1. Coût matière : fournée (`totalCost`, comme Analyse) ou par pièce (comme Menu Item) ?
2. Rattachement au mois : mois de la vente (`minute`) ou de l'event (`eventDate`) pour un event à cheval ?
3. Coût RH : ajusté (lignes `enabled`) ? avec ou sans responsables de zone ? Que montrer pour un event sans staffing (0 ou "non renseigné") ?
4. CA : inclure les ventes non mappées à un PdV ? Statut `V` seulement ?
5. Billets : définition de `ticketsBySpace` conservée ?
6. CA des produits sans article mappé : exclu, ou "non classé" ?
7. Nouvelle permission `analytics.fb.view` ou réutilisation de `nav.analytics.fb` / `front.fb.analyse` ?
8. A FAIRE : champs exacts du modèle `Event` pour les facettes (catégorie, type, sous-catégorie).
9. A FAIRE : champs de type d'espace (`Space`) et type/catégorie d'article (`ProductType`, `ProductCategory`).
