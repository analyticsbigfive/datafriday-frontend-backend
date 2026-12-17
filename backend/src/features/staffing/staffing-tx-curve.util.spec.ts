import { resolveTxCurves } from './staffing-tx-curve.util';

const startDay = new Date(Date.UTC(2026, 11, 19));
const windowStartMs = Date.UTC(2026, 11, 19, 12, 0); // 13:00 Paris (hiver, UTC+1)
const opts = { startDay, windowStartMs, timeZone: 'Europe/Paris' };

describe('resolveTxCurves', () => {
  it('convertit une minute locale datée en instant UTC aligné sur 30 min', () => {
    const m = resolveTxCurves({ shop1: { '2026-12-19T19:30': 2.5 } }, opts);
    const curve = m.get('shop1')!;
    expect([...curve.entries()]).toEqual([[Date.UTC(2026, 11, 19, 18, 30), 2.5]]);
  });

  it('pose un HH:MM sans date sur le jour de l event et reporte minuit au lendemain', () => {
    const m = resolveTxCurves({ shop1: { '19:00': 1, '00:30': 0.8 } }, opts);
    const curve = m.get('shop1')!;
    expect(curve.get(Date.UTC(2026, 11, 19, 18, 0))).toBe(1);
    expect(curve.get(Date.UTC(2026, 11, 19, 23, 30))).toBe(0.8); // 00:30 Paris le lendemain
  });

  it('ignore valeurs invalides, clés illisibles et formes inattendues', () => {
    const m = resolveTxCurves(
      { a: { '19:00': -1, 'abc': 3, '20:00': 'x' }, b: 'nope', c: null, d: { '21:00': 0.6 } },
      opts,
    );
    expect([...m.keys()]).toEqual(['d']);
    expect(resolveTxCurves(null, opts).size).toBe(0);
    expect(resolveTxCurves([1, 2], opts).size).toBe(0);
  });

  it('garde le max quand deux clés tombent dans la même tranche', () => {
    const m = resolveTxCurves({ s: { '19:00': 1, '19:10': 2 } }, opts);
    expect([...m.get('s')!.values()]).toEqual([2]);
  });
});
