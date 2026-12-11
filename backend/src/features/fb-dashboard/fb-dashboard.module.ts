import { Module } from '@nestjs/common';
import { FbDashboardController } from './fb-dashboard.controller';
import { FbDashboardService } from './fb-dashboard.service';
import { FbDashboardScopeService } from './fb-dashboard.scope.service';
import { FbDimensionsQuery, FbFacetsQuery, FbKpiQuery, FbMonthlySeriesQuery } from './fb-dashboard.ports';
import { FbDimensionsQueryImpl } from './fb-dimensions.query';
import { FbDimensionMapService } from './fb-dimension-map.service';
import { FbArticleScopeService } from './fb-article-scope.service';
import { AnalyseModule } from '../analyse/analyse.module';
import { FbKpiQueryImpl } from './fb-kpi.query';
import { FbMonthlySeriesQueryImpl } from './fb-monthly-series.query';
import { FbFacetsQueryImpl } from './fb-facets.query';
import { FbSharedReads } from './fb-shared-reads';
import { FbArticleScopePort } from './fb-article-scope.port';
import { FbCostsPort } from './fb-costs.port';
import { FbCostsService } from './fb-costs.service';
import { FbHrCostService } from './fb-hr-cost.service';
import { FbPricedSalesService } from './fb-priced-sales.service';
import { FbArticleSalesService } from './fb-article-sales.service';
import { FbEventsLoader } from './fb-events.loader';
import { CostTrackingModule } from '../cost-tracking/cost-tracking.module';
import { SpacesModule } from '../spaces/spaces.module';
import { StaffingModule } from '../staffing/staffing.module';
import { SpaceAccessService } from '../../core/auth/space-access.service';

/** PrismaModule et RedisModule sont globaux. CostTracking, Spaces et Staffing sont importés pour les coûts. */
@Module({
  imports: [AnalyseModule, CostTrackingModule, SpacesModule, StaffingModule],
  controllers: [FbDashboardController],
  providers: [
    FbDashboardService,
    FbDashboardScopeService,
    SpaceAccessService,
    FbSharedReads,
    FbDimensionMapService,
    { provide: FbArticleScopePort, useClass: FbArticleScopeService },
    FbEventsLoader,
    FbArticleSalesService,
    FbPricedSalesService,
    FbHrCostService,
    { provide: FbCostsPort, useClass: FbCostsService },
    { provide: FbKpiQuery, useClass: FbKpiQueryImpl },
    { provide: FbMonthlySeriesQuery, useClass: FbMonthlySeriesQueryImpl },
    { provide: FbDimensionsQuery, useClass: FbDimensionsQueryImpl },
    { provide: FbFacetsQuery, useClass: FbFacetsQueryImpl },
  ],
})
export class FbDashboardModule {}
