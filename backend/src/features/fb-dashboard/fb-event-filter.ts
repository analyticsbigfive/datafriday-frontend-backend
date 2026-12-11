import type { Prisma } from '@prisma/client';
import type { FbDashboardFilters, FbQueryContext } from './fb-dashboard.ports';

const DAY_MS = 86_400_000;
/** Même seuil que fb-revenue-filters.ts (conteneurs de saison, MAX_EVENT_SPAN_DAYS = 2). */
const MAX_EVENT_SPAN_MS = 2 * DAY_MS;

function utcDay(day?: string): Date | null {
  if (!day) return null;
  const d = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Bornes de période d'event : `from` inclus, `to` exclu (dateTo est inclusive côté API, donc +1 jour). */
export function eventPeriodBounds(f: FbDashboardFilters): { gte?: Date; lt?: Date } {
  const from = utcDay(f.dateFrom);
  const to = utcDay(f.dateTo);
  return { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + DAY_MS) } : {}) };
}

/**
 * Filtre Prisma des events du périmètre : espaces du contexte, catégorie / type / sous-catégorie
 * d'event, période sur `eventStartDate ?? eventDate` (COALESCE non exprimable, donc deux branches).
 */
export function fbEventWhere(ctx: FbQueryContext): Prisma.EventWhereInput {
  const f = ctx.filters;
  const range = eventPeriodBounds(f);
  const hasRange = range.gte || range.lt;
  return {
    tenantId: ctx.tenantId,
    spaceId: { in: ctx.spaces.map((s) => s.id) },
    ...(f.eventCategoryIds?.length ? { eventCategoryId: { in: f.eventCategoryIds } } : {}),
    ...(f.eventTypeIds?.length ? { eventTypeId: { in: f.eventTypeIds } } : {}),
    ...(f.eventSubcategoryIds?.length ? { eventSubcategoryId: { in: f.eventSubcategoryIds } } : {}),
    ...(hasRange ? { OR: [{ eventStartDate: range }, { eventStartDate: null, eventDate: range }] } : {}),
  };
}

/** Event conteneur de saison (amplitude > 2 jours) : exclu, comme dans le CA. */
export function isSeasonContainer(e: { eventDate: Date; eventStartDate?: Date | null; eventEndDate?: Date | null }): boolean {
  const start = (e.eventStartDate ?? e.eventDate).getTime();
  const end = (e.eventEndDate ?? e.eventStartDate ?? e.eventDate).getTime();
  return end - start > MAX_EVENT_SPAN_MS;
}
