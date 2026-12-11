import { Prisma } from '@prisma/client';
import type { FbDashboardFilters } from './fb-dashboard.ports';
import { eventDayColSql } from './fb-event-month.sql';

const DAY_MS = 86_400_000;
const inList = (values: string[]) => Prisma.join(values);

/**
 * Exclusion des events conteneurs de saison (voir space-sales-scope.service, MAX_EVENT_SPAN_DAYS = 2).
 * Approximation SQL : amplitude eventStartDate -> eventEndDate superieure a 2 jours.
 */
export function notContainerSql(alias: string): Prisma.Sql {
  const e = Prisma.raw(`"${alias}"`);
  return Prisma.sql`(COALESCE(${e}."eventEndDate", ${e}."eventStartDate", ${e}."eventDate") - COALESCE(${e}."eventStartDate", ${e}."eventDate")) <= INTERVAL '2 days'`;
}

/** Conditions sur l'event (categorie, type, sous-categorie). Vide si aucun filtre. */
export function eventFilterSql(alias: string, f: FbDashboardFilters): Prisma.Sql[] {
  const e = Prisma.raw(`"${alias}"`);
  const out: Prisma.Sql[] = [];
  if (f.eventCategoryIds?.length) out.push(Prisma.sql`${e}."eventCategoryId" IN (${inList(f.eventCategoryIds)})`);
  if (f.eventTypeIds?.length) out.push(Prisma.sql`${e}."eventTypeId" IN (${inList(f.eventTypeIds)})`);
  if (f.eventSubcategoryIds?.length) out.push(Prisma.sql`${e}."eventSubcategoryId" IN (${inList(f.eventSubcategoryIds)})`);
  return out;
}

/**
 * Filtres article : type et categorie via WeezeventProductMapping -> MenuItem (typeId / categoryId,
 * les valeurs recues sont des ids), plus le perimetre de menuItemIds fourni par FbArticleScopePort.
 * Aucune condition si aucun filtre actif (les produits non mappes restent alors dans le CA).
 */
export function articleFilterSql(
  productCol: string,
  tenantId: string,
  f: FbDashboardFilters,
  menuItemIds: string[] | null,
): Prisma.Sql[] {
  const conds: Prisma.Sql[] = [];
  if (f.articleTypes?.length) conds.push(Prisma.sql`mi."typeId" IN (${inList(f.articleTypes)})`);
  if (f.articleCategories?.length) conds.push(Prisma.sql`mi."categoryId" IN (${inList(f.articleCategories)})`);
  if (menuItemIds) conds.push(menuItemIds.length ? Prisma.sql`pm."menuItemId" IN (${inList(menuItemIds)})` : Prisma.sql`FALSE`);
  if (!conds.length) return [];
  const col = Prisma.raw(productCol);
  return [Prisma.sql`EXISTS (
    SELECT 1 FROM "WeezeventProductMapping" pm
    JOIN "MenuItem" mi ON mi."id" = pm."menuItemId"
    WHERE pm."tenantId" = ${tenantId} AND pm."weezeventProductId" = ${col} AND ${Prisma.join(conds, ' AND ')}
  )`];
}

/** Date locale 'YYYY-MM-DD' vers Date UTC minuit, ou null si absente ou invalide. */
function utcDay(day?: string): Date | null {
  if (!day) return null;
  const d = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Periode d'un event, valable pour le CA, les billets, les facettes, les couts et les dimensions.
 * Choix Bertrand (Q2) : mois de l'EVENT partout, jour de reference `eventStartDate ?? eventDate`
 * (meme regle que fbEventWhere et eventMonthOf). Q6 reste ouverte : billets des events joues.
 */
export function eventPeriodSql(alias: string, f: FbDashboardFilters): Prisma.Sql[] {
  const col = eventDayColSql(alias);
  const from = utcDay(f.dateFrom);
  const to = utcDay(f.dateTo);
  const out: Prisma.Sql[] = [];
  if (from) out.push(Prisma.sql`${col} >= ${from}`);
  if (to) out.push(Prisma.sql`${col} < ${new Date(to.getTime() + DAY_MS)}`);
  return out;
}

export function andAll(conds: Prisma.Sql[]): Prisma.Sql {
  return conds.length ? Prisma.sql`AND ${Prisma.join(conds, ' AND ')}` : Prisma.empty;
}
