# Lot 0A : source du CA HT pour GET /analytics/fb/dashboard

Statut : complet (lot 0A), à valider par Ulrich avant le lot 1. Lecture seule du code, rien d'exécuté hors EXPLAIN.
Le code fait foi (frontend/docs/modules/02_ANALYSE.md est partiellement périmé).

## 1. Tables agrégées candidates

### 1.1 SpaceRevenueMinuteItemAgg (candidate recommandée)
- Schéma : backend/prisma/schema.prisma:3117-3143.
- Grain : tenant x space x minute x weezeventEventId x weezeventLocationId x weezeventMerchantId x spaceElementId x weezeventProductId (unique l.3138).
- Colonnes utiles : revenueHt, transactionsCount, itemsCount, spaceElementId (PdV mappé), weezeventProductId (= SalesProduct.id, table « WeezeventProduct »), integrationId, weezeventEventId.
- Pas de menuItemId, type ou catégorie d'article stockés : résolus à la lecture via ProductMapping (table « WeezeventProductMapping », salesProductId unique, schema.prisma:1747-1767) -> MenuItem (typeId, categoryId, brandId) -> ProductType / ProductCategory / Brand (commentaire schema.prisma:3076-3083).
- Écriture : backend/src/features/aggregation/event-aggregation.queries.ts:134-185 (insertMinuteItemAggSql). Filtre `t.status = 'V'` (l.169), `deletedAt IS NULL`.
- `timezone` est toujours écrit 'Europe/Paris' en dur (l.145), donc inutilisable comme fuseau de l'espace.

### 1.2 SpaceRevenueMinuteAgg
- Schéma : schema.prisma:3044-3074. Grain : minute x event x location x merchant x spaceElement (sans produit).
- Pas de produit, donc pas de type/catégorie/marque d'article. Écriture : event-aggregation.queries.ts:88-132.
- N'applique PAS le filtre `status = 'V'` (l'item agg l'applique), donc les deux tables ne donnent pas exactement le même total (à confirmer par mesure, cf. questions).
- Utilisée par la liste des espaces : space-revenue-summary.queries.ts:32-52 (revenueBySpace), avec type d'élément merchshop vs F&B via SpaceElement.type.

### 1.3 SpaceProductRevenueDailyAgg
- Schéma : schema.prisma:3151-3171. Grain : jour x produit (unique tenant, space, day, product). PAS d'eventId ni de PdV.
- Écriture event-aggregation.queries.ts:271-300 : `day = eventDate::date`, recalculée sur la journée entière. Deux events le même jour sur le même espace s'écrasent (même clé). À EXCLURE pour un dashboard par catégorie d'event.

### 1.4 SpaceBasketMinuteAgg (hors liste, pour info)
- Grain minute x event x PdV x composition de panier (productKeys[]). Lecture : spaces/basket-agg-read.sql.ts. Inadaptée à un CA par article (un panier = plusieurs articles).

### 1.5 Formule HT (identique pour toutes)
- Source unique : backend/src/shared/sales/line-revenue.queries.ts:35-44 (lineRevenueHtSql), branchée via `revenueHtExpr` (event-aggregation.queries.ts:17).
- Weezevent avec `rawData->'payments'` : somme(amount - amount_vat)/100. Sinon : (unitPrice x quantity - reduction) / (1 + vat/100). Le commentaire du schéma l.3079-3083 (item agg « ne soustrait pas la remise ») est périmé : la formule est désormais commune.

### 1.6 Isolation inter-intégrations
- Correctif BUG-384-02 : event-aggregation.queries.ts:46-72 (buildIntegrationClause, isUnscopedRangeWindow). Sans intégration de job, la clause se limite aux intégrations mappées à l'espace (SpaceIntegrationScopeService) ; un event en mode `range` sans intégration est refusé.
- Mode prioritaire `integration-range` : `t.integrationId = Event.integrationId` + fenêtre de dates (l.27-28).
- `integrationId` des agrégats est une colonne de scoping hors clé unique (schema.prisma:3055-3059, 3126-3128). Donc une ligne d'agrégat est déjà propre à l'intégration de l'event. Le dashboard n'a pas besoin de refiltrer par intégration, mais doit joindre sur weezeventEventId = Event.id.
- Lignes jumelles (BUG-130-01, BUG-146-01) : la timeline déduplique par MAX sur les lignes écrites sous l'id Event ET sous le tag brut du conteneur (spaces/event-timeline-window.sql.ts:26-67). Pour le dashboard, ne joindre que `weezeventEventId = Event.id` évite le doublon, mais ne couvre pas un event qui n'existerait qu'en tag brut (BUG-123-01). Voir questions.

## 2. Rattachement à un Event, à un mois, à un type d'espace

- Event : `agg.weezeventEventId = Event.id` (DataFriday). Writer : aggregation.service.ts écrit l'id Event dans `weezeventEventId` (event-aggregation.queries.ts:94-98 via `i.eventId`). Précédent de lecture par article : cost-tracking/services/cost-tracking-revenue.service.ts:46-68 (CTE de fenêtre + JOIN WeezeventProductMapping).
- Catégorie / type / sous-catégorie d'event : colonnes `Event.eventTypeId`, `Event.eventCategoryId`, `Event.eventSubcategoryId` (schema.prisma:2833-2835) -> EventType (2748), EventCategory (2763, porte eventTypeId), EventSubcategory (2783, porte eventCategoryId). Tous nullables (un event sans type reste dans « non classé », à afficher).
- Espace : `Event.spaceId` ; `agg.spaceId` doit être égal (les events sans espace n'ont pas d'agrégat).
- Mois : deux options (question ouverte Q2). (a) Mois de l'event : `date_trunc('month', COALESCE(e."eventStartDate", e."eventDate") AT TIME ZONE 'UTC' AT TIME ZONE sp.timezone)`. L'agrégation utilise déjà la précédence eventStartDate puis eventDate (space-sales-scope.service.ts:109-111). (b) Mois de la vente : `date_trunc('month', agg.minute AT TIME ZONE 'UTC' AT TIME ZONE sp.timezone)`, même conversion que basket-agg-read.sql.ts:70. Ne PAS utiliser `agg.timezone` (toujours 'Europe/Paris', event-aggregation.queries.ts:97,145). Fuseau : `Space.timezone` (schema.prisma:~516, défaut Europe/Paris, nullable : COALESCE obligatoire, cf. space-sales-scope.service.ts:145).
- Type d'espace : `Space.spaceType` (String libre : Stadium, Arena...) et `Space.spaceTypeOther` (schema.prisma:~498-499). Attention : `SpaceElement.type` (merchshop, shop, hospitality...) est le type de POINT DE VENTE (Department.code), pas le type d'espace. La liste des espaces s'en sert pour séparer merch et F&B (space-revenue-summary.queries.ts:36-37).
- Article : `agg.weezeventProductId` -> `ProductMapping.salesProductId` (unique, donc 1 seul MenuItem) -> `MenuItem.typeId / categoryId / brandId`. Un produit non mappé tombe sur NULL (exclu par INNER JOIN dans cost-tracking, affiché « Non rattachés » dans les paniers).
- Industriel et fournisseur : PAS sur MenuItem. Ils vivent sur MarketPrice (`industrialId`, `supplierId`, schema.prisma:1232,1249) et se calculent via la recette (ingrédients, emballages, composants). Calcul applicatif existant : analyse/article-dimensions.service.ts (industrialShares, supplierCosts, comboChildren) et analyse/recipe-breakdown.ts. Conséquence : le SQL renvoie le CA par menuItemId, et le service ventile ensuite par parts d'industriel (filtre industriel/fournisseur appliqué en TypeScript, pas en SQL). Les combos se ventilent par `comboChildren.weight`.

## 3. Billets (ticketing)

- Comme la liste des espaces : space-revenue-summary.queries.ts:56-69 (ticketsBySpace) : `SUM(COALESCE(Event.ticketsScanned, Event.ticketsSold, 0))`, sur les seuls events passés (`eventDate <= NOW()`) ET ayant eu des ventes (`COALESCE(revenue,0) > 0 OR COALESCE(transactionCount,0) > 0`, règle Bertrand : sans vente, l'event n'a pas eu lieu). Colonnes Event : ticketsSold, ticketsScanned (schema.prisma:~2889-2890), revenue et transactionCount (rollup Event).
- Le service qui les expose : spaces/services/space-revenue-summary.service.ts (cache et fenêtre de saison). La liste des espaces cadre sur la SAISON la plus récente (latestSeasonWindows, l.18-26) ; le dashboard, lui, prend une période libre, donc ne réutilise pas cette fenêtre.
- Pas besoin de table agrégée pour les billets : lecture directe de Event, filtrable par les mêmes filtres d'event que le CA (même jointure).

## 4. Requêtes SQL candidates (EXPLAIN seul)

Base testée : LOCALE (backend/.env, DIRECT_URL = localhost:5432/datafriday_local, vérifié non prod). Session `begin read only ... rollback`, aucun SET, EXPLAIN sans ANALYZE. 174 050 lignes d'item agg, 816 events, 34 espaces. Mesure locale : 0 ligne d'agrégat orpheline (toutes ont un `weezeventEventId` = un Event existant).

### 4.1 CA HT par mois et par espace (filtres d'event, d'espace, d'article)
```sql
SELECT date_trunc('month', COALESCE(e."eventStartDate", e."eventDate") AT TIME ZONE 'UTC' AT TIME ZONE COALESCE(sp.timezone, 'Europe/Paris')) AS month,
       e."spaceId", SUM(a."revenueHt")::float AS "revenueHt"
FROM "Event" e
JOIN "Space" sp ON sp.id = e."spaceId" AND sp."tenantId" = e."tenantId"
JOIN "SpaceRevenueMinuteItemAgg" a ON a."tenantId" = e."tenantId" AND a."spaceId" = e."spaceId" AND a."weezeventEventId" = e.id
LEFT JOIN "WeezeventProductMapping" wpm ON wpm."weezeventProductId" = a."weezeventProductId" AND wpm."tenantId" = e."tenantId"
LEFT JOIN "MenuItem" mi ON mi.id = wpm."menuItemId"
WHERE e."tenantId" = $tenant
  AND COALESCE(e."eventStartDate", e."eventDate") >= $from AND COALESCE(e."eventStartDate", e."eventDate") < $to
  AND e."spaceId" = ANY($spaceIds)                       -- espaces accessibles (section 5) et filtre espaces
  AND (e."eventTypeId" = ANY($t) OR ...)                 -- type / catégorie / sous-catégorie d'event (clauses ajoutées si filtre)
  AND sp."spaceType" = ANY($spaceTypes)                  -- type d'espace
  AND mi."typeId" = ANY($tp) / mi."categoryId" = ANY($c) / mi."brandId" = ANY($b)   -- articles (le JOIN mapping n'est ajouté que si un filtre article existe)
GROUP BY 1, 2 ORDER BY 1, 2;
```
- Plan : Seq Scan Event (816 lignes, négligeable), puis Index Scan `SpaceRevenueMinuteItemAgg_tenantId_spaceId_weezeventEventId_idx` (schema.prisma:3140) en boucle imbriquée, mapping par `WeezeventProductMapping_weezeventProductId_key`, MenuItem par clé primaire. Aucun balayage complet de l'agrégat.
- Filtres industriel / fournisseur : à faire en TypeScript. Renvoyer le CA par (mois, espace, menuItemId) quand l'un de ces filtres est actif, puis appliquer `industrialShares` / `supplierCosts` d'article-dimensions.service.ts.
- Si aucun filtre article : on peut lire SpaceRevenueMinuteAgg (sans produit, plus petit), mais voir Q1 (écart de total).

### 4.2 Répartition du CA par type et catégorie d'article
```sql
SELECT pt.id AS "typeId", pt.name AS "typeName", pc.id AS "categoryId", pc.name AS "categoryName",
       SUM(a."revenueHt")::float AS "revenueHt", SUM(a."itemsCount")::float AS quantity
FROM "Event" e
JOIN "SpaceRevenueMinuteItemAgg" a ON a."tenantId" = e."tenantId" AND a."spaceId" = e."spaceId" AND a."weezeventEventId" = e.id
LEFT JOIN "WeezeventProductMapping" wpm ON wpm."weezeventProductId" = a."weezeventProductId" AND wpm."tenantId" = e."tenantId"
LEFT JOIN "MenuItem" mi ON mi.id = wpm."menuItemId"
LEFT JOIN "ProductType" pt ON pt.id = mi."typeId"
LEFT JOIN "ProductCategory" pc ON pc.id = mi."categoryId"
WHERE e."tenantId" = $tenant AND <mêmes filtres d'event, d'espace, de période que 4.1>
GROUP BY 1,2,3,4 ORDER BY 5 DESC;
```
- Plan : identique (index tenant/space/event sur l'agrégat, Bitmap sur Event_spaceId_integrationId_idx). Les lignes à mapping NULL ressortent avec type et catégorie NULL : à afficher « Non rattachés » (même convention que basket-agg-read.sql.ts:14-18), pour que la somme des parts égale le total.
- Pas de colonne de bornes de date indexée sur Event (`Event_eventDate_idx` existe, schema.prisma:2938, mais pas sur COALESCE(eventStartDate, eventDate)). Négligeable à 816 events ; à re-vérifier avec EXPLAIN sur le volume réel avant prod (jamais sans « EXPLAIN d'abord » sur les tables de transactions : ces requêtes ne les touchent pas).
- Plafond : le précédent cost-tracking borne à 100 events par lecture (cost-tracking-revenue.service.ts:15) et passe par un sémaphore + `queryWithWorkMem`. Une période libre multi-espaces peut dépasser 100 events : prévoir le même garde-fou et un cache Redis (clé tenant + filtres, TTL court si la période inclut aujourd'hui), comme cost-tracking-revenue.service.ts:37-42.

## 5. Permissions

- Frontend : frontend/src/constants/navigation.js:28 déclare `{ title: 'navFb', value: 'fb', route: null, permission: 'nav.analytics.fb' }` (route null : entrée affichée mais désactivée). Le commentaire l.14-16 dit que les `nav.analytics.*` ne sont attribués qu'à ADMIN.
- Backend : backend/src/core/rbac/permission-catalog.ts:32 (`nav.analytics.fb`, « Analytiques F&B », catégorie Navigation). Les commentaires l.30-31 disent qu'il est « remplacé fonctionnellement par front.fb.analyse ». La page Analyse protège ses routes par `@RequirePermissions('front.fb.analyse')` (analyse/analyse.controller.ts:30).
- Nouvelle permission `analytics.fb.view` : ajouter une entrée dans SYSTEM_PERMISSIONS (permission-catalog.ts:20) ; l'ajouter aux `permissions` des rôles voulus dans SYSTEM_ROLES (l.176, ex. « Analyste F&B » l.186-200 ; ADMIN reçoit ALL_CODES automatiquement). Synchronisation : RbacCatalogSyncService.onApplicationBootstrap (rbac-catalog-sync.service.ts) appelle `ensureSystemPermissionCatalog` à chaque démarrage, sous verrou consultatif ; un code NEUF est créé et accordé aux rôles système existants de tous les tenants, un code existant révoqué par un admin n'est jamais ré-accordé (l.12-16). Les rôles personnalisés ne reçoivent rien : un admin doit les cocher. Ordre de déploiement : backend avant frontend, et vérifier que le worker Render démarre aussi (il exécute la même sync).
- Frontend : changer `permission: 'nav.analytics.fb'` en `analytics.fb.view` (ou garder nav.analytics.fb et ajouter la nouvelle sur la route). Les deux codes distincts seraient redondants : question Q5.
- Restriction aux espaces accessibles : backend/src/core/auth/space-access.service.ts:29-36, `getAccessibleSpaceIds(user)` retourne 'ALL' (isSuperAdmin, isOwner ou allSpacesAccess, l.21-23) ou la liste `UserSpaceAccess`. Le dashboard doit intersecter le filtre « espaces » du client avec cette liste ; une liste vide donne un résultat vide, jamais « tous ». Pour un espace explicite demandé, `assertCanAccessAny` (l.86) lève l'erreur. Le TenantScope (mode warn, à passer en strict) ne remplace pas ce contrôle d'espace.

## 6. Risques et questions ouvertes

Risques techniques constatés :
1. Deux tables, deux définitions : SpaceRevenueMinuteAgg n'a pas de filtre `status = 'V'`, l'item agg oui (event-aggregation.queries.ts:121-170 vs 169). Le total « par article » peut différer du total « par espace » de la liste des espaces.
2. Périmètre Analyse vs brut : la timeline Analyse ne lit pas tout l'event, elle applique une fenêtre horaire et un scope de PdV (space-sales-scope.service.ts resolveEventSalesScope, event-timeline-window.sql.ts). Une lecture `weezeventEventId = Event.id` sans ces filtres peut donner un CA différent de l'écran Analyse pour le même event.
3. Lignes jumelles / events au tag brut seulement (BUG-130-01, BUG-123-01, BUG-146-01) : joindre sur Event.id uniquement peut en manquer ; joindre aussi sur le tag peut doubler sans déduplication MAX.
4. Produits non mappés : exclus ou « Non rattachés » selon le choix ; sans règle, le total des répartitions ne tombera pas sur le CA total.
5. Industriel / fournisseur : calcul par recette en TypeScript, coûteux sur beaucoup d'articles ; la part n'est pas un CA mesuré mais une ventilation par coût de recette (ne pas l'appeler CA réel).
6. Sources multiples d'un event (ADR multi-source, Digifood, caisse Data Friday) : les lignes d'agrégat portent des integrationId différents sous le même Event.id ; la somme est voulue par l'ADR mais à valider pour le dashboard.
7. Ne jamais lire SpaceProductRevenueDailyAgg (écrasement par jour, pas d'event).
8. `Event.revenue` (rollup) existe mais ne ventile ni par article ni par mois : ne sert qu'au contrôle de cohérence.

Questions pour Bertrand / Ulrich (aucune règle inventée) :
- Q1. Le CA du dashboard doit-il être égal à celui de la liste des espaces (SpaceRevenueMinuteAgg, avec ou sans statut V) ou à celui d'Analyse (fenêtre + PdV de la config de l'event) ?
- Q2. Le mois d'un CA est-il celui de la date de l'event ou celui de la minute de vente (un event après minuit) ?
- Q3. « Type d'espace » = `Space.spaceType` (Stadium, Arena...) ou le type de point de vente (SpaceElement.type) ? Faut-il aussi séparer merch / F&B comme la liste des espaces ?
- Q4. Que faire des events sans type / catégorie / sous-catégorie et des articles non mappés : ligne « Non classé » ou exclus ?
- Q5. `analytics.fb.view` remplace-t-elle `nav.analytics.fb` (menu) et `front.fb.analyse` (données), et quels rôles métier la reçoivent par défaut ?
- Q6. Billets : mêmes règles que la liste des espaces (scannés sinon vendus, events passés avec ventes) sur la période libre, ou tous les events de la période, futurs inclus ?
- Q7. Les filtres industriel et fournisseur portent-ils sur une part de recette (comme les donuts d'Analyse rendement) ou sur le CA entier des articles contenant cet industriel ?
