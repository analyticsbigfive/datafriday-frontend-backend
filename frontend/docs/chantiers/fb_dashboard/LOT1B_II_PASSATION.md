# Lot 1b-ii : passation (arrêt au seuil de contexte)

Dossier : backend/src/features/fb-dashboard/. tsc --noEmit : aucune erreur dans fb-dashboard. Rien n'est branché dans fb-dashboard.module.ts (les stubs restent actifs). Aucun spec écrit ni lancé. Aucun EXPLAIN lancé.

## Fait (compilable)
- fb-event-month.util.ts : eventMonthOf (QUESTION OUVERTE Q2, mois de rattachement).
- fb-event-filter.ts : fbEventWhere, eventPeriodBounds (dateTo inclusive), isSeasonContainer.
- fb-events.loader.ts : FbEventsLoader.bySpace (events + fuseau par espace).
- fb-map-limit.ts : mapLimit.
- fb-article-sales.sql.ts : queryArticleSalesByEvent (CTE eventTimelineWindowCtes, LEFT JOIN mapping, GROUP BY event x article). Note EXPLAIN à ajouter en tête.
- fb-article-sales.service.ts : cache Redis par (tenant, espace, event) `fb:sales:...:v1`, paquets de 100, sémaphore via SpaceSalesScopeService.
- fb-cost-convention.ts : unitCostOf (QUESTION OUVERTE Q1, fournée vs pièce).
- fb-priced-sales.service.ts : ventes valorisées (un costsAsOfMany par espace, repli MenuItem.totalCost).
- fb-material-cost.aggregate.ts : aggregateMaterialCost (null si aucun coût connu).

## Reste à faire
1. RH : fb-hr-cost.service.ts + fb-hr-cost.aggregate.ts (pure) + fb-hr-zone-manager.util.ts. EventStaffLine enabled (prisma.findMany par lots d'eventId), coût ajusté (Q3), responsable de zone inclus par constante isolée (Q4) : rz = calculator.zoneManagers(front activés, resolveSettings(spaceId).staffPerZoneManager), taux = HrRole algoKey RESPONSABLE_ZONE via hourlyRateFrom, amplitude répliquée de StaffingContextService.getEventContext (parseEventSessions, combineDayAndLocalTime, offsets -120/+60, DEFAULT_EVENT_DURATION_HOURS). FRONT_ALGO_KEYS non exporté dans staffing.service.ts (l.11) : l'exporter. Ne jamais appeler getStaffing. Null si aucun event de l'espace-mois n'a de lignes. Importer StaffingModule.
2. fb-costs.service.ts : FbCostsService extends FbCostsPort, fusion matière + RH par (mois, espace) ; filtre d'articles via set d'ids.
3. Dimensions : fb-dimensions.map.service.ts (ArticleDimensionsService.getDimensions(tenantId) une fois + requête MenuItem type/catégorie/marque ids ; cache Redis fb:dimensions:{tenantId}, TTL 10 min), fb-distribution.compute.ts (pure), fb-dimensions.query.ts (FbDimensionsQuery : type/catégorie en CA HT par ids ; industriel et marque en CA x poids de combo x part industriel, convention du front, QUESTION OUVERTE Q6 isolée ; supplierCost = coût as-of x parts fournisseur, combo = parts des enfants pondérées, Q8 isolée ; non mappé = « Non renseigné »).
4. fb-article-scope.service.ts : implémente FbArticleScopePort (existe déjà, créé par 1b-i) : ids des articles pour brandIds / industrialIds / supplierIds (Q7 isolée : article contenant la part vs CA entier).
5. Module : ajouter à fb-dashboard.module.ts les providers ci-dessus, importer CostTrackingModule, SpacesModule, StaffingModule, et exporter ArticleDimensionsService dans AnalyseModule (+ l'importer) ; vérifier l'absence de cycle avec app.module.imports.spec.ts (DATABASE_URL, ENCRYPTION_KEY, JWT_SECRET, GUEST_PIN_JWT_SECRET, GUEST_PIN_HMAC_SECRET factices) et démarrer l'app.
6. Specs (via scripts/test-serial.sh backend <un spec>) : eventMonthOf, aggregateMaterialCost (null vs 0), fbEventWhere/bornes, aggregate RH, répartition par parts, clé de cache.
7. EXPLAIN (sans ANALYZE, base locale, begin read only) de queryArticleSalesByEvent, résumé en tête du .sql.ts. backend/.env absent du worktree : utiliser celui du dépôt principal sans l'afficher.
