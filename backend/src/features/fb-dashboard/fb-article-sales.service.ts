import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { RedisService } from '../../core/redis/redis.service';
import { SpaceSalesScopeService } from '../spaces/services/space-sales-scope.service';
import { isEventOver } from '../../shared/utils/event-window.util';
import { FbSaleRow, queryArticleSalesByEvent } from './fb-article-sales.sql';
import type { FbEventRow, FbSpaceEvents } from './fb-events.loader';

/** Plafond d'events par requête SQL (même borne que cost-tracking-revenue.service.ts). */
export const FB_MAX_EVENTS_PER_QUERY = 100;
const TTL_OVER = 3600;
const TTL_LIVE = 300;
/** Espaces traités 3 par 3 (le sémaphore SQL borne de toute façon la charge). */
export const FB_SPACES_IN_PARALLEL = 3;

export const fbSalesCacheKey = (tenantId: string, spaceId: string, eventId: string) => `fb:sales:${tenantId}:${spaceId}:${eventId}:v2`;

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Ventes par (event, article), avec cache Redis par (tenant, espace, event) : TTL long pour un
 * event terminé, court sinon. Les events manquants au cache sont lus par paquets de 100 au plus,
 * sous le sémaphore `analyseBatchSemaphore` (concurrence SQL bornée à 2), avec les mêmes CTE que le CA (fb-scoped-sales.sql.ts). Clé v2 : périmètre unique, sans fenêtre horaire.
 */
@Injectable()
export class FbArticleSalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly salesScope: SpaceSalesScopeService,
  ) {}

  /** Map eventId -> lignes de vente, pour tous les events de l'espace fournis. */
  async forSpace(tenantId: string, space: FbSpaceEvents): Promise<Map<string, FbSaleRow[]>> {
    const result = new Map<string, FbSaleRow[]>();
    const missing: FbEventRow[] = [];
    await Promise.all(space.events.map(async (e) => {
      const hit = await this.redis.get<FbSaleRow[]>(fbSalesCacheKey(tenantId, space.spaceId, e.id));
      if (hit) result.set(e.id, hit);
      else missing.push(e);
    }));
    for (const batch of chunk(missing, FB_MAX_EVENTS_PER_QUERY)) {
      const rows = await this.salesScope.analyseBatchSemaphore.run(() => queryArticleSalesByEvent(this.prisma, tenantId, space.spaceId, batch.map((e) => e.id)));
      const byEvent = new Map<string, FbSaleRow[]>();
      for (const { eventId, ...sale } of rows) byEvent.set(eventId, [...(byEvent.get(eventId) ?? []), sale]);
      await Promise.all(batch.map((e) => {
        const sales = byEvent.get(e.id) ?? [];
        result.set(e.id, sales);
        const ttl = isEventOver(e, space.timeZone) ? TTL_OVER : TTL_LIVE;
        return this.redis.set(fbSalesCacheKey(tenantId, space.spaceId, e.id), sales, { ttl });
      }));
    }
    return result;
  }
}
