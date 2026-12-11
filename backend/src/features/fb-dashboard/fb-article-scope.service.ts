import { Injectable } from '@nestjs/common';
import type { FbQueryContext } from './fb-dashboard.ports';
import { FbArticleScopePort } from './fb-article-scope.port';
import { FbDimensionMapService } from './fb-dimension-map.service';
import { hasArticleScopeFilter, resolveScopeIds } from './fb-article-scope.resolve';

/** Périmètre d'articles des filtres marque, industriel et fournisseur, via la carte de dimensions. */
@Injectable()
export class FbArticleScopeService extends FbArticleScopePort {
  constructor(private readonly maps: FbDimensionMapService) {
    super();
  }

  async menuItemIdsFor(ctx: FbQueryContext): Promise<string[] | null> {
    if (!hasArticleScopeFilter(ctx.filters)) return null;
    return resolveScopeIds(await this.maps.forTenant(ctx.tenantId), ctx.filters);
  }
}
