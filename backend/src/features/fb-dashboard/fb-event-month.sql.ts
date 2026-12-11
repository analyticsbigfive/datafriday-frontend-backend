import { Prisma } from '@prisma/client';

/**
 * Pendant SQL de fb-event-month.util.ts (eventMonthOf) : une seule definition SQL du jour de
 * reference et du mois d'un event, partagee par le CA, les billets et les facettes.
 * Choix Bertrand (Q2) : mois de l'EVENT partout, `eventStartDate ?? eventDate`, en fuseau de l'espace.
 */
const DEFAULT_TZ = 'Europe/Paris';

/** Jour de reference de l'event (timestamp UTC naif) : COALESCE(eventStartDate, eventDate). */
export function eventDayColSql(alias: string): Prisma.Sql {
  const e = Prisma.raw(`"${alias}"`);
  return Prisma.sql`COALESCE(${e}."eventStartDate", ${e}."eventDate")`;
}

/** Fuseau de l'espace, avec le meme repli que eventMonthOf. `spaceAlias` designe la table Space. */
export function spaceTzSql(spaceAlias: string): Prisma.Sql {
  return Prisma.sql`COALESCE(${Prisma.raw(`"${spaceAlias}"`)}."timezone", ${DEFAULT_TZ})`;
}

/** Mois 'YYYY-MM' de l'event en fuseau de l'espace, equivalent exact de eventMonthOf. */
export function eventMonthSql(eventAlias: string, spaceAlias: string): Prisma.Sql {
  return Prisma.sql`TO_CHAR((${eventDayColSql(eventAlias)} AT TIME ZONE 'UTC') AT TIME ZONE ${spaceTzSql(spaceAlias)}, 'YYYY-MM')`;
}
