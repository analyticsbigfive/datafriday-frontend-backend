import { Prisma } from '@prisma/client';
import type { SqlClient } from '../../core/database/sql-client';
import type { FbQueryContext } from './fb-dashboard.ports';
import { andAll, eventPeriodSql, notContainerSql } from './fb-revenue-filters';

export type FbFacetKind = 'category' | 'type' | 'subcategory';
export interface FbFacetRow { id: string; label: string; count: number }

const KINDS: Record<FbFacetKind, { fk: string; table: string }> = {
  category: { fk: 'eventCategoryId', table: 'EventCategory' },
  type: { fk: 'eventTypeId', table: 'EventType' },
  subcategory: { fk: 'eventSubcategoryId', table: 'EventSubcategory' },
};

/**
 * Nombre d'events de la periode et des espaces autorises, par categorie, type ou sous-categorie.
 * Les compteurs ignorent les filtres d'event eux-memes (sinon une facette cochee masquerait ses
 * voisines). Events non classes : omis (question ouverte Bertrand Q4).
 */
export function eventFacetCounts(db: SqlClient, ctx: FbQueryContext, kind: FbFacetKind): Promise<FbFacetRow[]> {
  if (!ctx.spaces.length) return Promise.resolve([]);
  const { fk, table } = KINDS[kind];
  const fkCol = Prisma.raw(`e."${fk}"`);
  const conds = [...eventPeriodSql('e', ctx.filters), notContainerSql('e')];
  return db.$queryRaw<FbFacetRow[]>(Prisma.sql`
    SELECT f."id", f."name" AS "label", COUNT(*)::int AS "count"
    FROM "Event" e JOIN ${Prisma.raw(`"${table}"`)} f ON f."id" = ${fkCol}
    WHERE e."tenantId" = ${ctx.tenantId} AND e."spaceId" IN (${Prisma.join(ctx.spaces.map((s) => s.id))}) ${andAll(conds)}
    GROUP BY f."id", f."name"
    ORDER BY COUNT(*) DESC, f."name"
  `);
}
