import { combineDayAndLocalTime, utcOffsetMinutes } from '../../shared/utils/event-window.util';
import { SLOT_MS } from './staffing-schedule-optimizer';

/**
 * Courbe de transactions par minute prédite, par PDV, envoyée par Event Predict à
 * « Generate Staff » : `{ [elementId]: { [débutDeTranche]: max tx/min de la tranche } }`.
 * Le début de tranche est une minute locale du lieu, datée « YYYY-MM-DDTHH:MM » ou, quand la
 * source n'est pas datée, « HH:MM » (rattachée au jour de l'event).
 */
export type RawTxCurve = Record<string, Record<string, number>>;

const DATED = /^(\d{4})-(\d{2})-(\d{2})T(\d{1,2}):(\d{2})/;
const HHMM = /^(\d{1,2}):(\d{2})$/;

/** Instant UTC d'une minute locale datée (fuseau IANA), même méthode que combineDayAndLocalTime. */
function datedLocalToInstant(key: string, timeZone: string): number | null {
  const m = DATED.exec(key);
  if (!m) return null;
  const naiveUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  return naiveUtc - utcOffsetMinutes(new Date(naiveUtc), timeZone) * 60_000;
}

/**
 * Convertit la courbe reçue en `Map<elementId, Map<débutDeTrancheEpochMs, tx/min>>` alignée sur
 * des tranches de 30 min. Ignore (sans erreur) les valeurs non numériques, négatives ou non finies
 * et les clés illisibles. Les « HH:MM » sans date sont posées sur le jour de l'event ; une heure
 * antérieure de plus de 6 h au début de fenêtre est reportée au lendemain (minuit franchi).
 */
export function resolveTxCurves(
  raw: unknown,
  opts: { startDay: Date; windowStartMs: number; timeZone: string },
): Map<string, Map<number, number>> {
  const out = new Map<string, Map<number, number>>();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [elementId, slots] of Object.entries(raw as Record<string, unknown>)) {
    if (!elementId || !slots || typeof slots !== 'object' || Array.isArray(slots)) continue;
    const curve = new Map<number, number>();
    for (const [key, value] of Object.entries(slots as Record<string, unknown>)) {
      const tx = Number(value);
      if (value === null || value === '' || typeof value === 'boolean' || !Number.isFinite(tx) || tx < 0) continue;
      let at: number | null = datedLocalToInstant(key, opts.timeZone);
      if (at === null && HHMM.test(key)) {
        const d = combineDayAndLocalTime(opts.startDay, key, opts.timeZone);
        at = d ? d.getTime() : null;
        if (at !== null && at < opts.windowStartMs - 6 * 3_600_000) at += 24 * 3_600_000;
      }
      if (at === null) continue;
      const slotStart = Math.floor(at / SLOT_MS) * SLOT_MS;
      curve.set(slotStart, Math.max(curve.get(slotStart) ?? 0, tx));
    }
    if (curve.size > 0) out.set(elementId, curve);
  }
  return out;
}
