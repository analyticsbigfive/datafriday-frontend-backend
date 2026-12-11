/** Champs de date d'un event utiles au rattachement mensuel. */
export interface FbEventDays {
  eventDate: Date | string;
  eventStartDate?: Date | string | null;
}

const DEFAULT_TZ = 'Europe/Paris';

/**
 * Mois de rattachement d'un event, valable pour le CA, les billets, les coûts (matière et RH)
 * et les dimensions. Choix Bertrand (Q2) : mois de l'EVENT partout, mois local (fuseau `Space.timezone`) de `eventStartDate ?? eventDate`, la même
 * précédence que le jour de référence du coût as-of. Alternatives non retenues : date de fin,
 * mois de la minute de vente. Pendant SQL : fb-event-month.sql.ts (eventMonthSql), à garder identique. Renvoie 'YYYY-MM', ou null si la date est invalide.
 */
export function eventMonthOf(event: FbEventDays, timeZone?: string | null): string | null {
  const day = new Date((event.eventStartDate ?? event.eventDate) as Date | string);
  if (Number.isNaN(day.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || DEFAULT_TZ, year: 'numeric', month: '2-digit' }).formatToParts(day);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  return year && month ? `${year}-${month}` : null;
}
