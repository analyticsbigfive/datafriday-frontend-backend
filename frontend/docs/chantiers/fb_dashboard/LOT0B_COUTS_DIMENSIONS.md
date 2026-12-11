# Lot 0B : coûts et dimensions pour GET /analytics/fb/dashboard

Statut : lecture seule du code, rien d'exécuté. Sections complétées au fil de l'analyse.

## 1. Coût matière d'un mois pour un espace

### 1.1 Formule exacte (celle de l'Analyse, à reproduire à l'identique)

Front (`frontend/src/composables/useMetricsCalculator.js`, bloc `totals`) :

    cost = somme sur les lignes (event, article) de  unitCostOf(eventId, menuItemId) * quantity

avec `unitCostOf = makeCostFor(menuItemCostMap, menuItemCostByEvent)` (`frontend/src/utils/eventCostLookup.js`) :

1. si `menuItemCostByEvent[eventId][menuItemId]` existe et est un nombre fini : cette valeur ;
2. sinon `menuItemCostMap[menuItemId]` (coût courant) ;
3. sinon 0.

Donc : coût matière d'un event = somme sur ses articles de (quantité vendue x `totalCost` de l'article à la date de référence de l'event). Coût matière d'un mois pour un espace = somme de ces valeurs sur les events de l'espace rattachés à ce mois (voir 1.4 pour le rattachement).

Point de sémantique à noter : `MenuItem.totalCost` et `MenuItemCostSnapshot.totalCost` sont le « coût de fournée » (commentaire schema.prisma l.2533), et le front le multiplie directement par la quantité vendue. Il existe aussi `costPerPiece` et `numberOfPiecesRecipe`. Pour un article dont la recette fait 1 pièce, les deux coïncident. Pour parité avec l'Analyse on prend `totalCost` tel quel (voir question Q1).

### 1.2 Source du coût par article et par event

- `menuItemCostMap` (coût courant) : RPC `get_space_shop_details`, `MIN(MenuItem.totalCost)` par `menuItemId` pour les articles ayant un `WeezeventProductMapping` du tenant et un `totalCost` non nul (migration 20261116120000, bloc BUG-128-01). Même périmètre dans `EventCostsService.currentCosts`.
- coût à la date de l'event : `EventCostsService.getEventCosts` (`backend/src/features/analyse/event-costs.service.ts`) = `CostTrackingAsOfService.costsAsOfMany` puis `merge` : snapshot ou baseline si présent, sinon coût courant (`source: 'current'`).
- `costsAsOfMany(tenantId, { events, timeZone, menuItemIds })` : une seule lecture de `MenuItemCostSnapshot` par lot de 2000 articles quel que soit le nombre d'events (`readAsOfMany`, recherche dichotomique en mémoire par article et par instant). Contrainte : un seul `timeZone` par appel, donc un appel par espace (ou par fuseau), pas par event.
- Date de référence d'un event (`cost-tracking-event-reference.util.ts`, `resolveEventReference`) : ouverture des portes si saisie (`doors_open`), sinon minuit local du jour (`eventStartDate ?? eventDate`) du fuseau de l'espace. `source` du coût : `snapshot` (version <= instant), `baseline` (event avant le 1er snapshot : toute première version), `current` (aucun snapshot : `MenuItem.totalCost`).

### 1.3 Où sont les quantités vendues (grain event x article)

Il n'existe PAS de table agrégée au grain event x article. La source est `SpaceRevenueMinuteItemAgg` (grain minute x event x PdV x merchant x produit Weezevent) :
colonnes `minute`, `weezeventEventId`, `weezeventLocationId`, `spaceElementId`, `weezeventProductId`, `itemsCount` (quantité), `revenueHt`, `transactionsCount`. Pas de `menuItemId` : il se résout à la lecture par `WeezeventProductMapping (weezeventProductId, tenantId) -> menuItemId`.

Lecture de référence : `SpaceEventTimelineService` (`backend/src/features/spaces/services/space-event-timeline.service.ts`, branche `summary`, l.~70-130) avec les CTE `eventTimelineWindowCtes` (`backend/src/features/spaces/event-timeline-window.sql.ts`) :
- fenêtre par event `[windowStart, windowEnd)` sur `minute`, filtre `weezeventEventId IN (eventId, tagId)` quand l'event est lié à un conteneur de club ;
- `dedup` : `MAX` par minute pour éliminer les lignes jumelles inter-writers (BUG-130-01), obligatoire sinon quantités doublées ;
- périmètre PdV via `resolveEventSalesScope(spaceId, eventIds, tenantId)` (`SpaceSalesScopeService`), à ne pas réimplémenter ;
- sortie `summary` : par event x PdV x produit, `menuItemId`, `quantity`, `revenueHt`. Cache Redis par event déjà en place (« cached != null »).

Autre table : `SpaceProductRevenueDailyAgg` (jour x produit, sans event) : inutilisable pour un coût à la date d'event, et sans fenêtre d'event.

### 1.4 Algorithme batch proposé

Entrée : liste d'espaces, période [from, to].
1. Events : `Event` du tenant, `spaceId IN (...)`, date de l'event dans la période (voir Q2 pour la date de rattachement au mois). Une requête.
2. Quantités : pour chaque espace, un appel du `summary` de `getEventTimelineBatch` sur les ids d'events de l'espace (déjà batché par espace, cache par event, sémaphore `analyseBatchSemaphore`). Réduction immédiate en mémoire à `Map<eventId, Map<menuItemId, quantité>>` (on jette PdV et minute). Variante SQL à envisager : une requête unique par espace qui fait `GROUP BY eventId, menuItemId` (sans PdV), pour réduire le transfert.
3. Coûts : un `costsAsOfMany` par espace (même fuseau dans l'espace), avec `menuItemIds` = union des articles vus à l'étape 2 (et non tout le catalogue), plus une lecture unique de `currentCosts` (par tenant, identique pour tous les espaces).
4. Jointure en mémoire : pour chaque event, pour chaque article, `coût = asOf[eventId][menuItemId]?.totalCost ?? current[menuItemId] ?? 0` fois la quantité (règle de repli de `costFor`). Sommer par (espace, mois de l'event).
5. Réutiliser `EventCostsService.merge` plutôt que de le réécrire (ou extraire une méthode publique `getEventCostsBatch(tenantId, spaces[])` sans `assertSpaceAccessible` par espace : à faire une fois en amont).

Pas de résolution de recette ligne à ligne : tout est lu au niveau article (`totalCost` déjà calculé et figé en snapshot).

### 1.5 Volume estimé

Pas de comptage en base (lecture seule du code). Ordres de grandeur à confirmer par un `COUNT` en lecture seule avant l'implémentation :
- events : quelques dizaines par espace et par saison ; pour N espaces et 12 mois, de l'ordre de 100 à 600 events ;
- articles vendus distincts par event : quelques dizaines à ~200 ; paires (event, article) : ~10k à 100k, tenables en mémoire ;
- `SpaceRevenueMinuteItemAgg` : ~3k lignes par event (mesure citée dans `event-timeline-window.sql.ts`), soit 0,3 à 2 M de lignes lues pour 100 à 600 events, d'où l'intérêt du `GROUP BY` dans PostgreSQL et du cache Redis par event ;
- snapshots : une lecture par lot de 2000 articles et par espace, quelques milliers de lignes `MenuItemCostSnapshot`.
Point dur de coût : l'étape 2 (agrégat minute). Mesure déjà connue : `getEventTimelineBatch` sur 30 events pèse ~23 % du temps d'une page (mémoire projet). Prévoir un cache Redis du résultat par (tenant, espace, event) réduit à `eventId, menuItemId, quantité`, invalidé quand l'agrégat de l'event est recalculé, et ne jamais cacher un event futur ou en cours.

### 1.6 Points d'exactitude

- Même périmètre d'articles que l'Analyse : un article sans `WeezeventProductMapping` ou sans `totalCost` n'a pas de coût (0 dans l'Analyse). Pour le dashboard, compter ces ventes à part (« quantité sans coût ») au lieu de les compter à 0.
- Un produit Weezevent avec plusieurs mappings peut dupliquer des lignes à la jointure `WeezeventProductMapping` (CA compté deux fois) ; le `MIN(totalCost)` de la RPC masque ce cas côté coût. À vérifier par requête avant de produire le dashboard.
- Multi-intégrations : la dédup `MAX` par minute est indispensable (BUG-130-01 et BUG-384-02).
- Combos : le coût matière de l'Analyse n'est pas ventilé sur les enfants (coût du combo = son `totalCost`), alors que la répartition fournisseur déplie les enfants (voir 3). Les deux totaux peuvent diverger.

## 2. Coût RH par event et par mois

Source : `backend/src/features/staffing/staffing.service.ts`, `staffing-calculator.service.ts`, `staffing-generation.service.ts`, modèle `EventStaffLine`.

### 2.1 Formules

- Coût d'une ligne : `lineCost = hourlyRate * max((endTime - startTime) en heures, 0)` (`staffing-calculator.service.ts` l.412). `hourlyRate` est stocké sur la ligne (taux HT retenu, converti depuis HrRole par `hourlyRateFrom` : HOURLY, DAILY / DAILY_HOURS, MONTHLY / MONTHLY_HOURS).
- Coût AJUSTÉ d'un PdV (`adjustedCost`) = somme des `lineCost` des lignes `enabled = true` du PdV.
- Coût responsable de zone (`zoneManagerCost`) = `rz * rzRate * amplitudeHours`, avec `rz = CEIL(nb de lignes front activées / staffPerZoneManager)` (0 si `staffPerZoneManager` nul), `rzRate` = taux horaire du `HrRole` d'algoKey `RESPONSABLE_ZONE` du tenant (0 si absent, avec avertissement), `amplitudeHours` = fenêtre de staffing de l'event (`ctx.lineEnd - ctx.lineStart`, portes moins 2 h jusqu'à la fin plus offset, via `StaffingContextService`).
- Coût PRÉVU d'un PdV (`predictedCost`) = `ElementPerformance.staffCost` de (élément, configuration), figé à la dernière génération (`staffing-generation.service.ts` l.322-329).
- Totaux de `getStaffing` : `predictedCost = somme(predictedCost PdV) + zoneManagerCost` ; `adjustedCost = somme(adjustedCost PdV) + zoneManagerCost`.

### 2.2 Ce qui existe en lecture agrégée

`StaffingService.costsBySpace(tenantId, spaceId?, user?)` (GET `/hr-settings/costs`) : somme de `lineCost` des `EventStaffLine` activées, par espace, sans filtre de date, sans ventilation par mois, et SANS le coût responsable de zone. C'est donc un total toutes périodes qui ne coïncide pas avec les totaux de `getStaffing`. Il ne convient pas tel quel : il faut une requête batch propre.

Ne PAS appeler `getStaffing` par event en boucle : il écrit en base (recalage des horaires des lignes ALGO non modifiées, `$transaction` de `update`) et fait plusieurs lectures par event.

### 2.3 Rattachement au mois

`EventStaffLine` n'a pas de date propre autre que `startTime`/`endTime` (fenêtre de staffing, qui peut déborder minuit). Le rattachement naturel est celui de l'event : champs `Event.eventDate` (obligatoire), `eventStartDate`, `eventEndDate` (optionnels). Pour rester cohérent avec les coûts matière (qui prennent `eventStartDate ?? eventDate` comme jour de référence, `resolveEventReference`), proposer : mois = mois local (fuseau `Space.timezone`) de `eventStartDate ?? eventDate`. À valider (Q2).

### 2.4 Disponibilité par période

- Events passés (réel) : il n'existe pas de « coût RH réel » saisi après coup (pas de table de pointage ou de paie dans ce périmètre). Le plus proche d'un réel est le coût AJUSTÉ (lignes `EventStaffLine` retouchées par l'utilisateur) ; il n'existe que si les lignes ont été générées par `POST /events/:eventId/staffing/generate` (déclenché par l'utilisateur, pas de génération automatique ni de cron).
- Events futurs (prévu) : `ElementPerformance.staffCost` (prévu figé) et/ou les lignes générées (ajusté). Les lignes d'un event futur reflètent la fenêtre et les taux au moment de la génération.
- Event sans ligne générée : `adjustedCost = 0` et `predictedCost` possiblement hérité d'une génération d'un AUTRE event de la même configuration (la clé est (élément, configuration), pas l'event). Un 0 ne doit pas être publié comme un coût réel (règle maison « jamais un 0 € fabriqué ») : renvoyer `null` ou un indicateur « non renseigné ».

### 2.5 Algorithme batch proposé

Une requête SQL ou Prisma `groupBy` sur `EventStaffLine` joint à `Event` : `WHERE tenantId = ? AND enabled AND event.spaceId IN (...) AND date de l'event dans la période`, sélection `(eventId, spaceId, hourlyRate, startTime, endTime, algoKey)`, somme de `hourlyRate * heures` par event (SQL : `SUM(hourlyRate * GREATEST(EXTRACT(EPOCH FROM (endTime - startTime))/3600, 0))`), puis ajout éventuel du coût RZ en mémoire (nécessite `staffPerZoneManager` par espace via `StaffingContextService.resolveSettings`, le taux RZ une fois par tenant, et l'amplitude par event). Puis regroupement en mémoire par (espace, mois). Volume : quelques lignes par PdV et par event, soit environ 10 à 50 lignes par event.

### 2.6 Questions pour Bertrand (ne pas trancher)

- Q3 : coût RH du dashboard = prévu (`ElementPerformance.staffCost`) ou ajusté (lignes `enabled`) ? Les deux pour les events passés ? Lequel pour les futurs ?
- Q4 : inclure le coût responsable de zone (inclus dans les totaux de l'écran RH, absent de `costsBySpace`) ?
- Q5 : pour un event sans ligne de staff générée, afficher « non renseigné » ou 0 ?

## 3. Dimensions article : industriel, marque, fournisseur

Source : `backend/src/features/analyse/article-dimensions.service.ts` (`ArticleDimensionsService.getDimensions`, GET `/analyse/article-dimensions`, permission `front.fb.analyse`) et `recipe-breakdown.ts` (fonctions pures).

### 3.1 Comment sont obtenues les dimensions

- Marque : `MenuItem.brandId -> Brand.name` (`brandName`, null = « Non renseigné »).
- Industriel et fournisseur : portés par `MarketPrice` (`industrialId`, `supplierId`, plus `supplier` texte libre en repli). Chemin : `MenuItem -> ingrédients -> Ingredient.marketPriceId -> MarketPrice`, idem emballages, et composants (`MenuComponent`) via leurs ingrédients puis leurs sous-composants (profondeur max 6, garde anti-cycle).
- Coût d'une ligne : `costPerRecipeUnit * numberOfUnits` (ingrédient, emballage) ou `MenuComponent.unitCost * numberOfUnits` (composant, ventilé sur ses ingrédients au prorata de leur coût : `componentShares`, somme des parts = 1). Composant sans ingrédient ni coût : part « sans partenaire ».
- Parts industriel (`industrialSharesOf`) : prorata du coût des seules lignes portant un industriel, somme = 1, vide si aucun.
- Coût par fournisseur (`supplierCostsPerUnit`) : somme des parts de coût par fournisseur divisée par `numberOfPiecesRecipe` (coût PAR PIÈCE vendue). Fournisseur inconnu : `supplierId` et `name` null.
- Chargement déjà batché : sans `spaceId`, `getDimensions` charge tout le tenant (une requête articles avec recettes, puis graphe de composants niveau par niveau, 6 niveaux au plus). Avec `spaceId`, prix et enfants de combo sont propres à l'espace.

### 3.2 Calcul côté front aujourd'hui (`frontend/src/utils/articleDimensionBreakdown.js`)

- Marque et industriel : `metric(record)` (CA ou quantité) x `leaf.weight` (x part de l'industriel). Ce n'est pas du coût en euros, sauf à passer une métrique de coût.
- Fournisseur : toujours en euros de coût : `quantité x leaf.weight x unitCost` (pour un combo, `weight` = quantité de l'enfant par combo).
- Les combos sont dépliés en enfants (`expandToLeaves`) avant ventilation.

### 3.3 Carte proposée : `menuItemId -> parts de coût` (une fois par tenant)

Structure par `menuItemId` (feuille, combos déjà dépliés) :

    {
      unitCost: nombre,                          // coût par pièce vendue
      supplier:   [{ key, name, share }],        // somme des parts = 1
      industrial: [{ key, name, share }],        // somme = 1, vide = « Non renseigné »
      brand:      nom | null,
      typeName, categoryName,                    // voir section 4
      comboChildren: [{ menuItemId, quantity }]  // vide si non combo
    }

Application : `euros(dimension d) = somme sur (event, article) de quantité x coûtRetenu(event, article) x share_d`, cumulé par (espace, mois). Des PARTS (et non des montants fournisseur absolus) permettent de recaler sur la base de coût choisie (Q6, Q7).
Calcul : `getDimensions(tenantId)` sans `spaceId`, `share = supplierCosts.unitCost / somme`, dépliage des combos une fois, `Map` en mémoire.
Cache Redis : clé `fb:dimensions:{tenantId}:v1` via `RedisService.getOrSet` (`backend/src/core/redis/redis.service.ts`, garde anti-stampede `inflight`), TTL court (10 à 15 min). Invalidation explicite à prévoir sur écriture de recette, `MarketPrice`, ingrédient, composant, marque, mapping d'article : points d'accroche non identifiés dans ce lot. Le résultat est indépendant de l'espace si l'on ignore le prix par espace (il ne sert qu'aux poids de combos par CA).

### 3.4 Limite d'exactitude

Les parts sont calculées avec les prix et recettes COURANTS, alors que le coût matière suit les snapshots à la date de l'event. `MenuItemCostSnapshot.recipe` (JSON de lignes figées `{kind, refId, name, quantity, unitCost}`) permettrait un fournisseur « à la date de l'event », au prix d'une résolution refId -> MarketPrice plus lourde. Recommandation : parts courantes appliquées au coût as-of, indiqué sur le dashboard (Q7).

## 4. Type et catégorie d'un article

- `MenuItem.typeId -> ProductType` (`id`, `name`, `tenantId` nullable) et `MenuItem.categoryId -> ProductCategory` (`id`, `name`, `typeId`, `tenantId` nullable). Une catégorie appartient à un type (unique `(tenantId, typeId, name)`). Les deux FK sont optionnelles : prévoir « Non renseigné ».
- Déjà dans la lecture des records de l'Analyse : `space-event-timeline.service.ts` joint `ProductType pt ON pt.id = mi."typeId"` et `ProductCategory pc ON pc.id = mi."categoryId"` et renvoie `menuItemType` et `menuItemCategory`. Les obtenir dans la même jointure SQL que `menuItemId`, ou via la carte du 3.3.
- Ne pas confondre avec `EventCategory` et `EventType`, qui qualifient l'event.

## 5. Risques et questions ouvertes

### 5.1 Performance

1. Agrégat minute : lecture des quantités (~3k lignes par event) = coût dominant. Mitigation : `GROUP BY (eventId, menuItemId)` en SQL, cache Redis par event terminé, sémaphore `analyseBatchSemaphore`, parallélisme borné entre espaces.
2. Ne pas contourner `eventTimelineWindowCtes` (régression 12 à 32 s documentée le 2026-09-21, fenêtre `win` matérialisée).
3. `costsAsOfMany` : un appel par espace (fuseau) ; limiter `menuItemIds` aux articles vendus.
4. RH : jamais `getStaffing` en boucle (écritures et N requêtes) ; une requête agrégée.
5. Cache de la réponse finale : clé (tenant, espaces, période, version), TTL court sur le mois courant.

### 5.2 Exactitude

1. Bases de coût différentes : coût matière (`totalCost` de fournée x quantité, as-of) contre parts fournisseur (par pièce, courant) : la somme par fournisseur peut différer du coût matière total. Recaler par parts ou afficher l'écart.
2. `totalCost` (fournée) x quantité vendue : juste seulement si 1 vente = 1 fournée ; sinon `costPerPiece`. Parité avec l'Analyse d'abord, sans la modifier sans accord.
3. Event sans portes ni heure : référence = minuit local ; un changement de coût le jour du match ne s'applique qu'au suivant (voulu, lot 0 Cost tracking).
4. Articles sans mapping ou sans coût : signaler, jamais 0 fabriqué.
5. Events futurs : aucune vente donc coût matière nul ; seul le RH prévu existe. Ne pas mélanger réel et prévu sans l'indiquer.
6. Event multi-jours ou à cheval sur deux mois : dépend de la règle de rattachement (Q2).

### 5.3 Questions pour Bertrand

- Q1 : coût matière = `totalCost` (fournée, comme l'Analyse) ou `costPerPiece` ? Identiques pour une recette d'une pièce.
- Q2 : rattachement d'un event à un mois : date de début (`eventStartDate ?? eventDate`), de fin, ou date des ventes ? Fuseau de l'espace ?
- Q3 : coût RH prévu ou ajusté, pour les events passés et pour les futurs ?
- Q4 : inclure le coût du responsable de zone dans le coût RH ?
- Q5 : event sans ligne de staff générée : « non renseigné » ou 0 ?
- Q6 : répartitions industriel et marque en euros de COÛT matière (comme le fournisseur) ou en CA/quantité comme l'Analyse ? Recalées sur le coût matière total du mois ?
- Q7 : parts fournisseur et industriel au prix courant (rapide) ou à la date de l'event (plus lourd) ?
- Q8 : combo : coût porté par le combo (Analyse) ou ventilé sur les enfants (camembert fournisseur) ?
- Q9 : ventes sans article mappé ou sans coût : « non renseigné » dans les répartitions et hors coût, ou écartées ?
- Q10 : permission `front.fb.analyse` et filtrage par espaces accessibles de l'utilisateur ?
