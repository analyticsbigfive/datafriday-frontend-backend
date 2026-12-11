import { Injectable } from '@nestjs/common';
import { FbMonthlySeriesQuery, FbQueryContext } from './fb-dashboard.ports';
import { FbMonthlyPointDto } from './dto/fb-dashboard.response.dto';
import { FbSharedReads } from './fb-shared-reads';
import { mergeMonthly } from './fb-assemble';

@Injectable()
export class FbMonthlySeriesQueryImpl extends FbMonthlySeriesQuery {
  constructor(private readonly reads: FbSharedReads) {
    super();
  }

  async run(ctx: FbQueryContext): Promise<FbMonthlyPointDto[]> {
    const [revenue, costs] = await Promise.all([this.reads.revenue(ctx), this.reads.costsRows(ctx)]);
    return mergeMonthly(revenue, costs);
  }
}
