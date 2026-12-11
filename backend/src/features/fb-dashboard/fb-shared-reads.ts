import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import type { FbQueryContext } from './fb-dashboard.ports';
import { FbCostsPort, FbMonthlyCostRow } from './fb-costs.port';
import { FbArticleScopePort } from './fb-article-scope.port';
import { FbRevenueRow, monthlyRevenueBySpace } from './fb-revenue.sql';

/**
 * Lectures partagees par les KPI, la serie mensuelle et le service : memoisees par contexte de
 * requete (meme instance de `ctx`) pour que le CA et les couts ne soient calcules qu'une fois.
 */
@Injectable()
export class FbSharedReads {
  private readonly revenueMemo = new WeakMap<FbQueryContext, Promise<FbRevenueRow[]>>();
  private readonly costsMemo = new WeakMap<FbQueryContext, Promise<FbMonthlyCostRow[]>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly costs: FbCostsPort,
    private readonly articleScope: FbArticleScopePort,
  ) {}

  revenue(ctx: FbQueryContext): Promise<FbRevenueRow[]> {
    return this.memo(this.revenueMemo, ctx, async () =>
      monthlyRevenueBySpace(this.prisma, ctx, await this.articleScope.menuItemIdsFor(ctx)));
  }

  costsRows(ctx: FbQueryContext): Promise<FbMonthlyCostRow[]> {
    return this.memo(this.costsMemo, ctx, () => this.costs.monthly(ctx));
  }

  private memo<T>(store: WeakMap<FbQueryContext, Promise<T>>, ctx: FbQueryContext, load: () => Promise<T>): Promise<T> {
    let p = store.get(ctx);
    if (!p) store.set(ctx, (p = load()));
    return p;
  }
}
