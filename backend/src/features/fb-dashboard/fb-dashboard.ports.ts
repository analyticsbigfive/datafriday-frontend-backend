import {
  FbDistributionsDto,
  FbFacetsDto,
  FbKpisDto,
  FbMonthlyPointDto,
  FbSpaceDto,
} from './dto/fb-dashboard.response.dto';

/** Filtres de dimensions (hors perimetre d'espaces) transmis aux ports. */
export interface FbDashboardFilters {
  dateFrom?: string;
  dateTo?: string;
  eventCategoryIds?: string[];
  eventTypeIds?: string[];
  eventSubcategoryIds?: string[];
  articleTypes?: string[];
  articleCategories?: string[];
  brandIds?: string[];
  industrialIds?: string[];
  supplierIds?: string[];
}

/** Contexte commun : tenant, espaces DEJA restreints au perimetre autorise, filtres. */
export interface FbQueryContext {
  tenantId: string;
  spaces: FbSpaceDto[];
  filters: FbDashboardFilters;
}

/**
 * Ports a implementer par le lot 1b (requetes SQL reelles). Classes abstraites : elles servent
 * aussi de jetons d'injection Nest. Les implementations provisoires sont dans
 * fb-dashboard.stub-queries.ts.
 */
export abstract class FbKpiQuery {
  abstract run(ctx: FbQueryContext): Promise<FbKpisDto>;
}

export abstract class FbMonthlySeriesQuery {
  abstract run(ctx: FbQueryContext): Promise<FbMonthlyPointDto[]>;
}

export abstract class FbDimensionsQuery {
  abstract run(ctx: FbQueryContext): Promise<FbDistributionsDto>;
}

export abstract class FbFacetsQuery {
  abstract run(ctx: FbQueryContext): Promise<FbFacetsDto>;
}
