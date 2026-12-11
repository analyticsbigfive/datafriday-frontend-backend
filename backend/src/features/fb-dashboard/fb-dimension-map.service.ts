import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { RedisService } from '../../core/redis/redis.service';
import { ArticleDimensionsService } from '../analyse/article-dimensions.service';
import { buildDimensionMap } from './fb-dimension-map.build';
import type { FbArticleDim, FbDimensionMap } from './fb-dimension-map.types';

const TTL_SECONDS = 600;
export const fbDimensionsCacheKey = (tenantId: string) => `fb:dimensions:${tenantId}`;

/**
 * Carte des dimensions de tous les articles du tenant, lue une fois (getDimensions sans espace,
 * lecture batch) et mise en cache Redis 10 min. La clé ne porte que l'id du tenant.
 * Les parts utilisent les prix et recettes COURANTS (pas ceux de la date de l'event).
 */
@Injectable()
export class FbDimensionMapService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly dimensions: ArticleDimensionsService,
  ) {}

  async forTenant(tenantId: string): Promise<FbDimensionMap> {
    const entries = await this.redis.getOrSet<FbArticleDim[]>(fbDimensionsCacheKey(tenantId), () => this.load(tenantId), { ttl: TTL_SECONDS });
    return new Map(entries.map((e) => [e.menuItemId, e]));
  }

  private async load(tenantId: string): Promise<FbArticleDim[]> {
    const [{ items }, metas] = await Promise.all([
      this.dimensions.getDimensions(tenantId),
      this.prisma.menuItem.findMany({
        where: { tenantId, deletedAt: null },
        select: { id: true, typeId: true, categoryId: true, brandId: true, productType: { select: { name: true } }, productCategory: { select: { name: true } }, brand: { select: { name: true } } },
      }),
    ]);
    return [...buildDimensionMap(items, metas).values()];
  }
}
