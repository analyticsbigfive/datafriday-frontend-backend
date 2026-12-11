import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { FbKpiQuery, FbQueryContext } from './fb-dashboard.ports';
import { FbKpisDto } from './dto/fb-dashboard.response.dto';
import { FbSharedReads } from './fb-shared-reads';
import { ticketingTotal } from './fb-revenue.sql';
import { buildKpis } from './fb-assemble';

@Injectable()
export class FbKpiQueryImpl extends FbKpiQuery {
  constructor(private readonly prisma: PrismaService, private readonly reads: FbSharedReads) {
    super();
  }

  async run(ctx: FbQueryContext): Promise<FbKpisDto> {
    const [revenue, costs, ticketing] = await Promise.all([
      this.reads.revenue(ctx),
      this.reads.costsRows(ctx),
      ticketingTotal(this.prisma, ctx),
    ]);
    return buildKpis(revenue, ticketing, costs);
  }
}
