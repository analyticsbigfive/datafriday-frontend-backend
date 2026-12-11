import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/database/prisma.service';

export interface FbEventStaffAgg {
  eventId: string;
  lineCount: number;
  adjustedCost: number;
  frontEnabled: number;
}

/**
 * Lignes de staff agrégées par event, en une requête groupée (jamais getStaffing, qui écrit).
 * Coût ajusté = SUM(taux x heures) des lignes `enabled`, heures = max(fin - début, 0), comme
 * StaffingCalculatorService.lineCost. `frontEnabled` = lignes activées dont l'algoKey est « front ».
 *
 * EXPLAIN (sans ANALYZE, base locale, SET TRANSACTION READ ONLY, 2026-12-11) : HashAggregate sur
 * Seq Scan de EventStaffLine (393 lignes en local, coût 22), filtre eventId = ANY + tenantId. Aucun
 * souci de volume attendu (10 à 50 lignes par event) ; l'index (eventId, elementId) sert au-delà.
 */
export async function queryStaffAggByEvent(prisma: PrismaService, tenantId: string, eventIds: string[], frontKeys: readonly string[]): Promise<FbEventStaffAgg[]> {
  if (!eventIds.length) return [];
  const rows = await prisma.$queryRaw<Array<{ eventId: string; lineCount: bigint; adjustedCost: number | null; frontEnabled: bigint }>>(Prisma.sql`
    SELECT l."eventId" AS "eventId",
           COUNT(*) AS "lineCount",
           SUM(CASE WHEN l."enabled" THEN l."hourlyRate" * GREATEST(EXTRACT(EPOCH FROM (l."endTime" - l."startTime")) / 3600.0, 0) ELSE 0 END) AS "adjustedCost",
           COUNT(*) FILTER (WHERE l."enabled" AND l."algoKey" IN (${Prisma.join(frontKeys as string[])})) AS "frontEnabled"
    FROM "EventStaffLine" l
    WHERE l."tenantId" = ${tenantId} AND l."eventId" IN (${Prisma.join(eventIds)})
    GROUP BY l."eventId"`);
  return rows.map((r) => ({ eventId: r.eventId, lineCount: Number(r.lineCount), adjustedCost: Number(r.adjustedCost ?? 0), frontEnabled: Number(r.frontEnabled) }));
}
