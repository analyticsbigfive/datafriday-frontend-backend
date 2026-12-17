import { curveHasActivity, optimizeStaffSchedule, requiredStaff, SLOT_MS } from './staffing-schedule-optimizer';

const at = (h: number, m = 0) => Date.UTC(2026, 11, 19, h, m);
const H = 3_600_000;

/** Courbe : valeur par défaut `base`, surchargée par tranche via `{ 'HH:MM': tx }`. */
function curve(fromH: number, toH: number, base: number, over: Record<string, number> = {}) {
  const c = new Map<number, number>();
  for (let t = at(fromH); t < at(toH); t += SLOT_MS) {
    const d = new Date(t);
    const key = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
    c.set(t, over[key] ?? base);
  }
  return c;
}

describe('requiredStaff', () => {
  it('0 sans transaction, puis plus petit k tel que tx/k <= 0,5', () => {
    expect(requiredStaff(0)).toBe(0);
    expect(requiredStaff(0.3)).toBe(1);
    expect(requiredStaff(0.5)).toBe(1);
    expect(requiredStaff(0.51)).toBe(2);
    expect(requiredStaff(3)).toBe(6);
  });
  it('ignore les valeurs invalides', () => {
    expect(requiredStaff(NaN)).toBe(0);
    expect(requiredStaff(-2)).toBe(0);
  });
});

describe('optimizeStaffSchedule', () => {
  it('retourne null sans activité (repli sur la fenêtre pleine)', () => {
    const r = optimizeStaffSchedule({
      windowStartMs: at(14), windowEndMs: at(22), curve: curve(14, 22, 0),
      hasManager: true, cashierMinHours: [1], runnerMinHours: [1],
    });
    expect(r).toBeNull();
    expect(curveHasActivity(new Map())).toBe(false);
  });

  it('exemple de la spec : Manager seul tant que tx <= 0,5, runner à la demi-heure inférieure', () => {
    // tx 0,3 jusqu'à 16:30 exclu ; 0,8 à partir de la tranche 16:30 (dépassement vu à 16:45).
    const over: Record<string, number> = {};
    for (const k of ['16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30']) over[k] = 0.8;
    const r = optimizeStaffSchedule({
      windowStartMs: at(14), windowEndMs: at(22), curve: curve(14, 22, 0.3, over),
      hasManager: true, cashierMinHours: [2], runnerMinHours: [2],
    })!;
    expect(r.manager).toEqual({ startMs: at(14), endMs: at(22) });
    // 0,8 réclame 2 staffs : Manager + 1 caissier (ordre Manager, caissier, runner).
    expect(r.cashiers[0].startMs).toBe(at(16, 30));
    expect(r.runners[0]).toBeUndefined();
  });

  it('3 tx/min avec 2 staffs présents : un 3e entre', () => {
    const r = optimizeStaffSchedule({
      windowStartMs: at(14), windowEndMs: at(16), curve: curve(14, 16, 3),
      hasManager: true, cashierMinHours: [0, 0], runnerMinHours: [0, 0],
    })!;
    // requis 6 plafonné à l'équipe (5) : tous entrent dès la première tranche.
    expect(r.manager).toBeTruthy();
    expect(r.cashiers).toHaveLength(2);
    expect(r.runners).toHaveLength(2);
    for (const s of [...r.cashiers, ...r.runners]) expect(s.startMs).toBe(at(14));
  });

  it('sans Manager, le premier caissier entre à la première tranche avec des transactions', () => {
    const r = optimizeStaffSchedule({
      windowStartMs: at(14), windowEndMs: at(20), curve: curve(14, 20, 0, { '15:00': 0.4, '15:30': 0.4 }),
      hasManager: false, cashierMinHours: [0], runnerMinHours: [0],
    })!;
    expect(r.manager).toBeNull();
    expect(r.cashiers[0].startMs).toBe(at(15));
    expect(r.cashiers[0].endMs).toBe(at(16)); // sortie à la fin de la dernière tranche utile
  });

  it('libère les runners, puis les caissiers, le Manager restant jusqu à la fin', () => {
    // Pic 3 tx/min de 14:00 à 16:00 (équipe complète), puis 0,4 : seul le Manager est réclamé.
    const over: Record<string, number> = { '14:00': 3, '14:30': 3, '15:00': 3, '15:30': 3 };
    const r = optimizeStaffSchedule({
      windowStartMs: at(14), windowEndMs: at(20), curve: curve(14, 20, 0.4, over),
      hasManager: true, cashierMinHours: [1, 1], runnerMinHours: [1, 1],
    })!;
    expect(r.manager).toEqual({ startMs: at(14), endMs: at(20) });
    for (const s of [...r.cashiers, ...r.runners]) {
      expect(s.startMs).toBe(at(14));
      expect(s.endMs).toBe(at(16));
    }
  });

  it('retient un staff tant que son minimum d heures n est pas atteint', () => {
    const over: Record<string, number> = { '14:00': 1.5, '14:30': 1.5 }; // 3 staffs 14:00-15:00 puis 0,4
    const r = optimizeStaffSchedule({
      windowStartMs: at(14), windowEndMs: at(22), curve: curve(14, 22, 0.4, over),
      hasManager: true, cashierMinHours: [4], runnerMinHours: [2],
    })!;
    // requis 3 : Manager, caissier, runner. Le runner part à 16:00 (2 h), le caissier à 18:00 (4 h).
    expect(r.runners[0]).toEqual({ startMs: at(14), endMs: at(16) });
    expect(r.cashiers[0]).toEqual({ startMs: at(14), endMs: at(18) });
  });

  it('ne rappelle jamais un staff parti : il reste pendant un creux suivi d un second pic', () => {
    const over: Record<string, number> = { '14:00': 1.5, '14:30': 1.5, '19:00': 1.5, '19:30': 1.5 };
    const r = optimizeStaffSchedule({
      windowStartMs: at(14), windowEndMs: at(21), curve: curve(14, 21, 0.4, over),
      hasManager: true, cashierMinHours: [0], runnerMinHours: [0],
    })!;
    expect(r.cashiers[0]).toEqual({ startMs: at(14), endMs: at(20) });
    expect(r.runners[0]).toEqual({ startMs: at(14), endMs: at(20) });
  });

  it('avance le début d un staff tardif pour respecter son minimum d heures', () => {
    const r = optimizeStaffSchedule({
      windowStartMs: at(14), windowEndMs: at(22), curve: curve(14, 22, 0.4, { '21:00': 1.5, '21:30': 1.5 }),
      hasManager: true, cashierMinHours: [3], runnerMinHours: [3],
    })!;
    // Entre à 21:00, fin de fenêtre 22:00 : 1 h < 3 h, début ramené à 19:00.
    expect(r.cashiers[0]).toEqual({ startMs: at(19), endMs: at(22) });
    expect((r.cashiers[0].endMs - r.cashiers[0].startMs) / H).toBe(3);
  });

  it('un staff jamais réclamé par la courbe n est pas planifié', () => {
    const r = optimizeStaffSchedule({
      windowStartMs: at(14), windowEndMs: at(20), curve: curve(14, 20, 0.4),
      hasManager: true, cashierMinHours: [1, 1], runnerMinHours: [1],
    })!;
    expect(r.manager).toBeTruthy();
    expect(r.cashiers[0]).toBeUndefined();
    expect(r.runners[0]).toBeUndefined();
  });

  it('une fenêtre qui démarre à 14:15 entre le Manager à 14:15 et les autres à la tranche', () => {
    const r = optimizeStaffSchedule({
      windowStartMs: at(14, 15), windowEndMs: at(18), curve: curve(14, 18, 1.2),
      hasManager: true, cashierMinHours: [0], runnerMinHours: [0],
    })!;
    expect(r.manager!.startMs).toBe(at(14, 15));
    expect(r.cashiers[0].startMs).toBe(at(14, 15)); // jamais avant le début de fenêtre
  });
});
