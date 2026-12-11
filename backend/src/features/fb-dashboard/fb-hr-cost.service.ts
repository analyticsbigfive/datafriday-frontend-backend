import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { StaffingCalculatorService } from '../staffing/staffing-calculator.service';
import { StaffingContextService } from '../staffing/services/staffing-context.service';
import { chunk } from './fb-article-sales.service';
import type { FbQueryContext } from './fb-dashboard.ports';
import { FbEventsLoader } from './fb-events.loader';
import { FbEventHrCost, FbHrCostRow, aggregateHrCost } from './fb-hr-cost.aggregate';
import { FB_HR_FRONT_ALGO_KEYS, FB_HR_INCLUDE_ZONE_MANAGER } from './fb-hr-convention';
import { queryStaffAggByEvent } from './fb-hr-lines.sql';
import { staffingAmplitudeHours, zoneManagerCost } from './fb-hr-zone-manager.util';

const EVENTS_PER_QUERY = 500;

/**
 * Coût RH par (mois, espace), lecture seule : lignes `EventStaffLine` activées groupées par event
 * en SQL, plus le responsable de zone (rz via StaffingCalculatorService, ratio par espace, taux du
 * rôle RESPONSABLE_ZONE du tenant). N'appelle jamais StaffingService.getStaffing (il écrit).
 */
@Injectable()
export class FbHrCostService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loader: FbEventsLoader,
    private readonly calculator: StaffingCalculatorService,
    private readonly staffingContext: StaffingContextService,
  ) {}

  async monthly(ctx: FbQueryContext): Promise<FbHrCostRow[]> {
    const spaces = await this.loader.bySpace(ctx);
    const eventIds = spaces.flatMap((s) => s.events.map((e) => e.id));
    const aggs = new Map<string, Awaited<ReturnType<typeof queryStaffAggByEvent>>[number]>();
    for (const ids of chunk(eventIds, EVENTS_PER_QUERY)) {
      for (const a of await queryStaffAggByEvent(this.prisma, ctx.tenantId, ids, FB_HR_FRONT_ALGO_KEYS)) aggs.set(a.eventId, a);
    }
    const needsZone = FB_HR_INCLUDE_ZONE_MANAGER && [...aggs.values()].some((a) => a.frontEnabled > 0);
    const zoneRate = needsZone ? await this.zoneManagerRate(ctx.tenantId) : 0;
    const out: FbEventHrCost[] = [];
    for (const space of spaces) {
      const ratio = needsZone ? (await this.staffingContext.resolveSettings(space.spaceId, ctx.tenantId)).staffPerZoneManager : null;
      for (const e of space.events) {
        const a = aggs.get(e.id);
        const rz = ratio !== null && a ? this.calculator.zoneManagers(a.frontEnabled, ratio) : 0;
        const zone = rz > 0 ? zoneManagerCost(rz, zoneRate, staffingAmplitudeHours(e, space.timeZone)) : 0;
        out.push({ spaceId: space.spaceId, month: e.month, lineCount: a?.lineCount ?? 0, adjustedCost: a?.adjustedCost ?? 0, zoneManagerCost: zone });
      }
    }
    return aggregateHrCost(out);
  }

  private async zoneManagerRate(tenantId: string): Promise<number> {
    const role = await this.prisma.hrRole.findFirst({ where: { tenantId, algoKey: 'RESPONSABLE_ZONE' } });
    return role ? (this.calculator.hourlyRateFrom(role.rateType, role.rate) ?? 0) : 0;
  }
}
