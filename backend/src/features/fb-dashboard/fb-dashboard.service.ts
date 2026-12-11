import { Injectable } from '@nestjs/common';
import { RedisService } from '../../core/redis/redis.service';
import { CurrentUserData } from '../../core/auth/decorators/current-user.decorator';
import { FbDashboardScopeService } from './fb-dashboard.scope.service';
import { FbDimensionsQuery, FbFacetsQuery, FbKpiQuery, FbMonthlySeriesQuery, FbQueryContext } from './fb-dashboard.ports';
import { FbSharedReads } from './fb-shared-reads';
import { countSpacesWithoutCost } from './fb-assemble';
import { buildFbDashboardCacheKey } from './fb-dashboard.cache-key';
import { FbDashboardQueryDto } from './dto/fb-dashboard.query.dto';
import { FbDashboardResponseDto } from './dto/fb-dashboard.response.dto';

/** TTL court : les agregats evoluent pendant les matchs. */
const CACHE_TTL_SEC = 120;

@Injectable()
export class FbDashboardService {
  constructor(
    private readonly scope: FbDashboardScopeService,
    private readonly kpis: FbKpiQuery,
    private readonly monthly: FbMonthlySeriesQuery,
    private readonly dimensions: FbDimensionsQuery,
    private readonly facets: FbFacetsQuery,
    private readonly redis: RedisService,
    private readonly reads: FbSharedReads,
  ) {}

  async getDashboard(tenantId: string, user: CurrentUserData, query: FbDashboardQueryDto): Promise<FbDashboardResponseDto> {
    const { spaceIds, spaceTypes, ...filters } = query;
    const spaces = await this.scope.resolveSpaces(tenantId, user, { spaceIds, spaceTypes });
    const key = buildFbDashboardCacheKey(tenantId, spaces.map((s) => s.id), filters);
    return this.redis.getOrSet(key, () => this.build({ tenantId, spaces, filters }), { ttl: CACHE_TTL_SEC });
  }

  private async build(ctx: FbQueryContext): Promise<FbDashboardResponseDto> {
    const [kpis, monthly, distributions, facets, costRows] = await Promise.all([
      this.kpis.run(ctx),
      this.monthly.run(ctx),
      this.dimensions.run(ctx),
      this.facets.run(ctx),
      this.reads.costsRows(ctx),
    ]);
    return {
      period: { from: ctx.filters.dateFrom ?? null, to: ctx.filters.dateTo ?? null },
      kpis,
      spaces: ctx.spaces,
      monthly,
      distributions,
      facets,
      meta: { spacesWithoutCost: countSpacesWithoutCost(ctx.spaces, costRows), generatedAt: new Date().toISOString() },
    };
  }
}
