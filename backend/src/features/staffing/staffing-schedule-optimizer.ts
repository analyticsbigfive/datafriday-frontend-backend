/**
 * Horaires optimaux des staffs d'un PDV (Event Predict, onglet RH).
 *
 * Fonction PURE, sans accès base. Règles (Bertrand, 2026-12-17) :
 * - le Manager de PDV (s'il y en a un) garde toute la fenêtre ;
 * - les autres staffs entrent quand `tx/min ÷ staffs présents > 0,5`, par tranche de 30 min
 *   (valeur de la tranche = MAX des tx/min de la tranche), à la demi-heure inférieure ;
 * - ordre d'entrée : [Manager], caissier, runner, caissier, runner, etc. ;
 * - personne n'est renvoyé puis rappelé : un staff sort quand plus aucune tranche à venir
 *   ne le réclame, et jamais avant son minimum d'heures (agence, 6 h par défaut) ;
 * - ordre de sortie : runners, puis caissiers, le Manager en dernier (fin de fenêtre) ;
 * - sortie arrondie à la demi-heure supérieure (fin de la dernière tranche utile).
 */

export const SLOT_MS = 30 * 60_000;
/** Seuil de la règle : un staff de plus est requis tant que tx/min ÷ présents dépasse ce ratio. */
export const TX_PER_STAFF_THRESHOLD = 0.5;
/** Minimum d'heures par jour quand l'agence (ou la personne) n'en renseigne pas. */
export const DEFAULT_MIN_HOURS = 6;

export interface MemberSchedule {
  startMs: number;
  endMs: number;
}

export interface ScheduleInput {
  windowStartMs: number;
  windowEndMs: number;
  /** Début de tranche (epoch ms, multiple de 30 min) → max des tx/min de la tranche. */
  curve: Map<number, number>;
  hasManager: boolean;
  /** Minimum d'heures de chaque caissier / runner, dans l'ordre des lignes. */
  cashierMinHours: number[];
  runnerMinHours: number[];
}

export interface ScheduleResult {
  manager: MemberSchedule | null;
  cashiers: MemberSchedule[];
  runners: MemberSchedule[];
}

interface Member {
  kind: 'MANAGER' | 'CASHIER' | 'RUNNER';
  index: number;
  minMs: number;
  startMs: number | null;
  endMs: number | null;
}

/** Nombre de staffs réclamés par une tranche : plus petit k tel que tx/k ≤ 0,5. */
export function requiredStaff(txPerMin: number): number {
  if (!Number.isFinite(txPerMin) || txPerMin <= 0) return 0;
  return Math.ceil(txPerMin / TX_PER_STAFF_THRESHOLD - 1e-9);
}

/** Vrai si la courbe réclame au moins un staff quelque part (sinon repli sur la fenêtre pleine). */
export function curveHasActivity(curve: Map<number, number> | null | undefined): boolean {
  if (!curve) return false;
  for (const v of curve.values()) if (v > 0) return true;
  return false;
}

/** Ordre d'entrée : [Manager], caissier, runner, caissier, runner, … (le reliquat suit). */
function entryOrder(input: ScheduleInput): Member[] {
  const members: Member[] = [];
  const mk = (kind: Member['kind'], index: number, hours: number): Member => ({
    kind,
    index,
    minMs: Math.max(0, hours) * 3_600_000,
    startMs: null,
    endMs: null,
  });
  if (input.hasManager) members.push(mk('MANAGER', 0, 0));
  const c = input.cashierMinHours;
  const r = input.runnerMinHours;
  for (let i = 0; i < Math.max(c.length, r.length); i++) {
    if (i < c.length) members.push(mk('CASHIER', i, c[i]));
    if (i < r.length) members.push(mk('RUNNER', i, r[i]));
  }
  return members;
}

export function optimizeStaffSchedule(input: ScheduleInput): ScheduleResult | null {
  const { windowStartMs, windowEndMs } = input;
  if (!(windowEndMs > windowStartMs) || !curveHasActivity(input.curve)) return null;

  const team = entryOrder(input);
  if (team.length === 0) return { manager: null, cashiers: [], runners: [] };

  const firstSlot = Math.floor(windowStartMs / SLOT_MS) * SLOT_MS;
  const slots: number[] = [];
  for (let t = firstSlot; t < windowEndMs; t += SLOT_MS) slots.push(t);

  // Staffs réclamés par tranche (plafonné à l'équipe), puis max des tranches à venir.
  const required = slots.map((t) => Math.min(team.length, requiredStaff(input.curve.get(t) ?? 0)));
  const suffixMax = new Array<number>(slots.length).fill(0);
  let run = 0;
  for (let i = slots.length - 1; i >= 0; i--) {
    run = Math.max(run, required[i]);
    suffixMax[i] = run;
  }

  const present: Member[] = [];
  let nextEntry = 0;
  const enter = (m: Member, at: number) => {
    m.startMs = Math.max(at, windowStartMs);
    present.push(m);
  };

  // Le Manager est là toute la fenêtre.
  if (input.hasManager) {
    enter(team[0], windowStartMs);
    nextEntry = 1;
  }

  const releaseRank = (m: Member) => (m.kind === 'RUNNER' ? 0 : m.kind === 'CASHIER' ? 1 : 2);

  for (let i = 0; i < slots.length; i++) {
    const t = slots[i];
    // Sorties d'abord : plus aucune tranche à venir ne réclame ce staff.
    while (present.length > Math.max(suffixMax[i], input.hasManager ? 1 : 0)) {
      const candidates = present
        .filter((m) => m.kind !== 'MANAGER' && t - (m.startMs as number) >= m.minMs)
        // runners d'abord, puis caissiers ; le dernier entré part le premier.
        .sort((a, b) => releaseRank(a) - releaseRank(b) || (b.startMs as number) - (a.startMs as number));
      const leaver = candidates[0];
      if (!leaver) break; // minimum d'heures pas atteint : il reste, on revoit à la tranche suivante
      leaver.endMs = Math.min(t, windowEndMs);
      present.splice(present.indexOf(leaver), 1);
    }
    // Entrées : tant que la tranche réclame plus de staffs que présents.
    while (present.length < required[i] && nextEntry < team.length) {
      enter(team[nextEntry++], t);
    }
  }

  const out: ScheduleResult = { manager: null, cashiers: [], runners: [] };
  for (const m of team) {
    if (m.startMs === null) {
      // Jamais réclamé par la courbe : il n'est pas planifié (l'effectif calculé dépasse la demande).
      continue;
    }
    let startMs = m.startMs;
    const endMs = m.endMs ?? windowEndMs;
    // Minimum d'heures : si la fin de fenêtre raccourcit le staff, on avance son début.
    if (m.kind !== 'MANAGER' && endMs - startMs < m.minMs) {
      startMs = Math.max(windowStartMs, endMs - m.minMs);
    }
    const sched = { startMs, endMs };
    if (m.kind === 'MANAGER') out.manager = sched;
    else if (m.kind === 'CASHIER') out.cashiers[m.index] = sched;
    else out.runners[m.index] = sched;
  }
  return out;
}
