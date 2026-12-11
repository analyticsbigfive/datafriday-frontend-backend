import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/database/prisma.service';
import { queryWithWorkMem } from '../../core/database/query-with-work-mem';
import { notContainerSql } from './fb-revenue-filters';
import { fbScopedSalesCtes } from './fb-scoped-sales.sql';

export interface FbSaleRow {
  /** null = produit sans article mappé (compté dans le CA, jamais dans un coût). */
  menuItemId: string | null;
  quantity: number;
  revenueHt: number;
}
export interface FbEventSaleRow extends FbSaleRow {
  eventId: string;
}

/**
 * Quantités et CA HT par (event, article) pour UN espace, sur le périmètre de ventes UNIQUE du
 * Dashboard F&B (fb-scoped-sales.sql.ts, partagé avec le CA) : jointure Event.id, dédup, conteneurs
 * exclus, sans fenêtre horaire ni périmètre de PdV. Somme des lignes = CA du dashboard.
 *
 * EXPLAIN (sans ANALYZE, base locale, begin read only, 2026-12-11, 1 espace, 100 events) : Nested
 * Loop depuis la CTE evs (Index Scan Event_pkey sur les ids), puis Index Scan
 * SpaceRevenueMinuteItemAgg_tenantId_spaceId_weezeventEventId_idx via LATERAL ; jointure
 * WeezeventProductMapping par WeezeventProductMapping_weezeventProductId_key. Aucun Seq Scan sur
 * l'agrégat. Le LEFT JOIN conserve les produits non mappés (« Non renseigné »).
 */
export async function queryArticleSalesByEvent(
  prisma: PrismaService,
  tenantId: string,
  spaceId: string,
  eventIds: string[],
): Promise<FbEventSaleRow[]> {
  if (!eventIds.length) return [];
  const rows = await queryWithWorkMem<any[]>(prisma, Prisma.sql`
    ${fbScopedSalesCtes({
      tenantId,
      spaceIds: [spaceId],
      eventConds: [Prisma.sql`e."id" IN (${Prisma.join(eventIds)})`, notContainerSql('e')],
      aggConds: [],
    })}
    SELECT
      dd."eventId"                        AS "eventId",
      wpm."menuItemId"                    AS "menuItemId",
      SUM(dd."revenueHt")::numeric(14,2)  AS "revenueHt",
      SUM(dd."itemsCount")::integer       AS quantity
    FROM dedup dd
    LEFT JOIN "WeezeventProductMapping" wpm
      ON wpm."weezeventProductId" = dd."weezeventProductId"
     AND wpm."tenantId" = ${tenantId}
    GROUP BY dd."eventId", wpm."menuItemId"
  `);
  return rows.map((r) => ({
    eventId: r.eventId as string,
    menuItemId: (r.menuItemId as string | null) ?? null,
    quantity: Number(r.quantity || 0),
    revenueHt: Number(r.revenueHt || 0),
  }));
}
