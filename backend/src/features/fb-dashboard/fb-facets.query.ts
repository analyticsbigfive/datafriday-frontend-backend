import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { FbFacetsQuery, FbQueryContext } from './fb-dashboard.ports';
import { FbFacetDto, FbFacetsDto } from './dto/fb-dashboard.response.dto';
import { eventFacetCounts } from './fb-facets.sql';
import { spaceTypeFacets } from './fb-facets.assemble';

@Injectable()
export class FbFacetsQueryImpl extends FbFacetsQuery {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async run(ctx: FbQueryContext): Promise<FbFacetsDto> {
    const [eventCategories, eventTypes, eventSubcategories] = await Promise.all([
      eventFacetCounts(this.prisma, ctx, 'category'),
      eventFacetCounts(this.prisma, ctx, 'type'),
      eventFacetCounts(this.prisma, ctx, 'subcategory'),
    ]);
    return { eventCategories, eventTypes, eventSubcategories, spaceTypes: spaceTypeFacets(ctx.spaces) as FbFacetDto[] };
  }
}
