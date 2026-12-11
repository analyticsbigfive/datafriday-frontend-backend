import { Prisma } from '@prisma/client';
import type { SqlClient } from '../../core/database/sql-client';
import type { FbQueryContext } from './fb-dashboard.ports';
import { andAll, articleFilterSql, eventFilterSql, eventPeriodSql, notContainerSql } from './fb-revenue-filters';
import { fbScopedSalesCtes } from './fb-scoped-sales.sql';

export interface FbRevenueRow { month: string; spaceId: string; revenue: number }

/**
 * CA HT par mois de l'EVENT (eventStartDate ?? eventDate, fuseau de l'espace) et par espace, sur le
 * perimetre de ventes unique (fb-scoped-sales.sql.ts : jointure Event.id, dedup, conteneurs exclus,
 * sans fenetre horaire ni perimetre de PdV), partage avec les quantites par article.
 *
 * EXPLAIN (sans ANALYZE, base locale, begin read only, 2026-12-11, espace de 340 events) : Nested
 * Loop depuis la CTE evs (events filtres par periode eventStartDate ?? eventDate, Bitmap Index Scan
 * Event_spaceId_integrationId_idx) puis Index Scan SpaceRevenueMinuteItemAgg_tenantId_spaceId_weezeventEventId_idx
 * via LATERAL. Aucun Seq Scan sur l'agregat (seul Space, 1 ligne).
 */
export function monthlyRevenueBySpace(
  db: SqlClient,
  ctx: FbQueryContext,
  menuItemIds: string[] | null,
): Promise<FbRevenueRow[]> {
  const f = ctx.filters;
  if (!ctx.spaces.length) return Promise.resolve([]);
  return db.$queryRaw<FbRevenueRow[]>(Prisma.sql`
    ${fbScopedSalesCtes({
      tenantId: ctx.tenantId,
      spaceIds: ctx.spaces.map((s) => s.id),
      eventConds: [...eventFilterSql('e', f), ...eventPeriodSql('e', f), notContainerSql('e')],
      aggConds: articleFilterSql('a."weezeventProductId"', ctx.tenantId, f, menuItemIds),
    })}
    SELECT d."month", d."spaceId", SUM(d."revenueHt")::float AS "revenue"
    FROM dedup d
    GROUP BY 1, 2
    ORDER BY 1, 2
  `);
}

/**
 * Billets (scannes, sinon vendus) des events DEJA JOUES avec ventes, comme ticketsBySpace de la
 * liste des espaces, mais sur la periode libre (question ouverte Bertrand Q6 : tous les events de
 * la periode, futurs inclus, ou seulement les joues ; ici : les joues, regle de la liste).
 */
export async function ticketingTotal(db: SqlClient, ctx: FbQueryContext): Promise<number> {
  if (!ctx.spaces.length) return 0;
  const conds = [...eventFilterSql('e', ctx.filters), ...eventPeriodSql('e', ctx.filters), notContainerSql('e')];
  const rows = await db.$queryRaw<Array<{ total: number | null }>>(Prisma.sql`
    SELECT SUM(COALESCE(e."ticketsScanned", e."ticketsSold", 0))::int AS "total"
    FROM "Event" e
    WHERE e."tenantId" = ${ctx.tenantId} AND e."spaceId" IN (${Prisma.join(ctx.spaces.map((s) => s.id))})
      AND e."eventDate" <= NOW()
      AND (COALESCE(e."revenue", 0) > 0 OR COALESCE(e."transactionCount", 0) > 0)
      ${andAll(conds)}
  `);
  return rows[0]?.total ?? 0;
}
