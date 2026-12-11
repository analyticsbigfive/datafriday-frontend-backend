import { Injectable } from '@nestjs/common';
import { FbDimensionsQuery, FbQueryContext } from './fb-dashboard.ports';
import type { FbDistributionsDto } from './dto/fb-dashboard.response.dto';
import { FbArticleScopePort } from './fb-article-scope.port';
import { FbDimensionMapService } from './fb-dimension-map.service';
import { FbPricedSalesService } from './fb-priced-sales.service';
import { computeDistributions } from './fb-distribution.compute';

/**
 * Distributions du dashboard sur la période et les filtres du contexte. Réutilise les ventes
 * valorisées (FbPricedSalesService, qui lit le cache de FbArticleSalesService) : pas de second
 * appel à costsAsOfMany. Type et catégorie sont filtrés ici par la carte ; marque, industriel et
 * fournisseur arrivent déjà restreints par FbArticleScopePort.
 */
@Injectable()
export class FbDimensionsQueryImpl extends FbDimensionsQuery {
  constructor(
    private readonly priced: FbPricedSalesService,
    private readonly maps: FbDimensionMapService,
    private readonly scope: FbArticleScopePort,
  ) {
    super();
  }

  async run(ctx: FbQueryContext): Promise<FbDistributionsDto> {
    const ids = await this.scope.menuItemIdsFor(ctx);
    const [lines, map] = await Promise.all([
      this.priced.priced(ctx, ids ? new Set(ids) : null),
      this.maps.forTenant(ctx.tenantId),
    ]);
    return computeDistributions(lines, map, { articleTypes: ctx.filters.articleTypes, articleCategories: ctx.filters.articleCategories });
  }
}
