import { DEFAULT_OFFSET_CLOSE_MINUTES, DEFAULT_OFFSET_OPEN_MINUTES } from '../staffing/staffing-calculator.service';
import { DEFAULT_EVENT_DURATION_HOURS, combineDayAndLocalTime, parseEventSessions } from '../../shared/utils/event-window.util';
import type { FbEventRow } from './fb-events.loader';

const HOUR_MS = 3_600_000;

/**
 * Amplitude (heures) de la fenêtre de staffing d'un event : portes moins 2 h jusqu'à la fin plus 1 h.
 * Réplique exacte de StaffingContextService.getEventContext (lecture seule, aucune écriture).
 */
export function staffingAmplitudeHours(event: FbEventRow, timeZone: string): number {
  const startDay: Date = event.eventStartDate ?? event.eventDate;
  const endDay: Date = event.eventEndDate ?? startDay;
  const sessions = parseEventSessions(event.sessions);
  const doorsOpen = combineDayAndLocalTime(startDay, sessions[0]?.doorsOpening, timeZone) ?? startDay;
  const doorsClose =
    combineDayAndLocalTime(endDay, event.eventEndTime ?? sessions[sessions.length - 1]?.showTime, timeZone) ??
    new Date(doorsOpen.getTime() + DEFAULT_EVENT_DURATION_HOURS * HOUR_MS);
  const start = doorsOpen.getTime() + DEFAULT_OFFSET_OPEN_MINUTES * 60_000;
  const end = doorsClose.getTime() + DEFAULT_OFFSET_CLOSE_MINUTES * 60_000;
  return (end - start) / HOUR_MS;
}

/** Coût responsable de zone = rz x taux horaire x amplitude (rz = CEIL(front / ratio), 0 sans ratio). */
export function zoneManagerCost(zoneManagers: number, hourlyRate: number, amplitudeHours: number): number {
  if (zoneManagers <= 0 || hourlyRate <= 0 || amplitudeHours <= 0) return 0;
  return zoneManagers * hourlyRate * amplitudeHours;
}
