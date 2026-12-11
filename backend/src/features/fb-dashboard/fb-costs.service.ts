import { Injectable } from '@nestjs/common';
import { FbArticleScopePort } from './fb-article-scope.port';
import { FbCostsPort, FbMonthlyCostRow } from './fb-costs.port';
import type { FbQueryContext } from './fb-dashboard.ports';
import { mergeCosts } from './fb-costs.merge';
import { FbHrCostService } from './fb-hr-cost.service';
import { aggregateMaterialCost } from './fb-material-cost.aggregate';
import { FbPricedSalesService } from './fb-priced-sales.service';

/**
 * Coûts mensuels du Dashboard F&B : matière (ventes valorisées as-of, filtrées par le périmètre
 * d'articles) et RH (lignes de staff activées). Le coût RH n'est pas filtré par article : c'est un
 * coût d'event, sans lien avec les articles vendus.
 */
@Injectable()
export class FbCostsService extends FbCostsPort {
  constructor(
    private readonly priced: FbPricedSalesService,
    private readonly hr: FbHrCostService,
    private readonly articleScope: FbArticleScopePort,
  ) {
    super();
  }

  async monthly(ctx: FbQueryContext): Promise<FbMonthlyCostRow[]> {
    const ids = await this.articleScope.menuItemIdsFor(ctx);
    const [lines, hrRows] = await Promise.all([this.priced.priced(ctx, ids ? new Set(ids) : null), this.hr.monthly(ctx)]);
    return mergeCosts(aggregateMaterialCost(lines), hrRows);
  }
}
