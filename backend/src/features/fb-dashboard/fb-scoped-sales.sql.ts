import { Prisma } from '@prisma/client';
import { andAll } from './fb-revenue-filters';
import { eventMonthSql } from './fb-event-month.sql';

export interface FbScopedSalesParams {
  tenantId: string;
  spaceIds: string[];
  /** Conditions sur l'alias SQL `e` de Event (filtres d'event, periode, conteneurs, ids). */
  eventConds: Prisma.Sql[];
  /** Conditions sur l'alias SQL `a` de SpaceRevenueMinuteItemAgg (filtres article). */
  aggConds: Prisma.Sql[];
}

/**
 * PERIMETRE DE VENTES UNIQUE du Dashboard F&B (decision 2026-12-11) : CA, quantites, couts matiere
 * et repartitions lisent tous ces deux CTE, jamais de copie divergente.
 *   - `evs` : events du perimetre (filtres, periode, conteneurs exclus), avec leur mois.
 *   - `dedup` : lignes de SpaceRevenueMinuteItemAgg jointes sur Event.id (weezeventEventId), sans
 *     fenetre horaire ni perimetre de PdV, dedupliquees (MAX par cle de minute, comme
 *     event-timeline-window.sql.ts) pour ecarter les lignes jumelles.
 * Une ligne d'agregat est deja propre a l'integration de l'event (BUG-384-02) ; la jointure sur le
 * tag brut du conteneur est exclue car, sans fenetre horaire, elle multiplierait le CA entre events
 * d'un meme club. Colonnes de `dedup` : eventId, month, spaceId, minute, spaceElementId,
 * weezeventLocationId, weezeventMerchantId, weezeventProductId, revenueHt, itemsCount.
 */
export function fbScopedSalesCtes(p: FbScopedSalesParams): Prisma.Sql {
  return Prisma.sql`
    WITH evs AS MATERIALIZED (
      SELECT e."id", e."spaceId", ${eventMonthSql('e', 'sp')} AS "month"
      FROM "Event" e JOIN "Space" sp ON sp."id" = e."spaceId"
      WHERE e."tenantId" = ${p.tenantId} AND e."spaceId" IN (${Prisma.join(p.spaceIds)}) ${andAll(p.eventConds)}
    ),
    dedup AS (
      SELECT evs."id" AS "eventId", evs."month", a."spaceId", a."minute", a."spaceElementId", a."weezeventLocationId",
             a."weezeventMerchantId", a."weezeventProductId", MAX(a."revenueHt") AS "revenueHt", MAX(a."itemsCount") AS "itemsCount"
      FROM evs
      CROSS JOIN LATERAL (
        SELECT * FROM "SpaceRevenueMinuteItemAgg" a
        WHERE a."tenantId" = ${p.tenantId} AND a."spaceId" = evs."spaceId" AND a."weezeventEventId" = evs."id"
          ${andAll(p.aggConds)}
      ) a
      GROUP BY evs."id", evs."month", a."spaceId", a."minute", a."spaceElementId", a."weezeventLocationId",
               a."weezeventMerchantId", a."weezeventProductId"
    )`;
}
