import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import type { FbQueryContext } from './fb-dashboard.ports';
import { fbEventWhere, isSeasonContainer } from './fb-event-filter';
import { eventMonthOf } from './fb-event-month.util';

export interface FbEventRow {
  id: string;
  spaceId: string;
  eventDate: Date;
  eventStartDate: Date | null;
  eventEndDate: Date | null;
  eventEndTime: string | null;
  sessions: unknown;
  /** 'YYYY-MM' (voir fb-event-month.util.ts). */
  month: string;
}

export interface FbSpaceEvents {
  spaceId: string;
  timeZone: string;
  events: FbEventRow[];
}

/** Events du périmètre (période, filtres d'event, espaces), groupés par espace avec leur fuseau. */
@Injectable()
export class FbEventsLoader {
  constructor(private readonly prisma: PrismaService) {}

  async bySpace(ctx: FbQueryContext): Promise<FbSpaceEvents[]> {
    if (!ctx.spaces.length) return [];
    const [events, spaces] = await Promise.all([
      this.prisma.event.findMany({
        where: fbEventWhere(ctx),
        select: { id: true, spaceId: true, eventDate: true, eventStartDate: true, eventEndDate: true, eventEndTime: true, sessions: true },
        orderBy: { eventDate: 'asc' },
      }),
      this.prisma.space.findMany({ where: { tenantId: ctx.tenantId, id: { in: ctx.spaces.map((s) => s.id) } }, select: { id: true, timezone: true } }),
    ]);
    const tzOf = new Map(spaces.map((s) => [s.id, s.timezone || 'Europe/Paris']));
    const grouped = new Map<string, FbSpaceEvents>();
    for (const e of events) {
      if (!e.spaceId || isSeasonContainer(e)) continue;
      const timeZone = tzOf.get(e.spaceId) ?? 'Europe/Paris';
      const month = eventMonthOf(e, timeZone);
      if (!month) continue;
      const group = grouped.get(e.spaceId) ?? { spaceId: e.spaceId, timeZone, events: [] };
      group.events.push({ ...e, spaceId: e.spaceId, eventEndTime: e.eventEndTime ?? null, month });
      grouped.set(e.spaceId, group);
    }
    return [...grouped.values()];
  }
}
