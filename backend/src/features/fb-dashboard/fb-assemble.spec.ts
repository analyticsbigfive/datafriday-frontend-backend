import { buildKpis, countSpacesWithoutCost, marginPctOf, mergeMonthly, sumOrNull, totalCostOf } from './fb-assemble';
import { spaceTypeFacets } from './fb-facets.assemble';

const rev = (month: string, spaceId: string, revenue: number) => ({ month, spaceId, revenue });
const cost = (month: string, spaceId: string, costMaterial: number | null, costHr: number | null) => ({ month, spaceId, costMaterial, costHr });

describe('fb-assemble', () => {
  it('sumOrNull : null si tout est null', () => {
    expect(sumOrNull([null, null])).toBeNull();
    expect(sumOrNull([])).toBeNull();
    expect(sumOrNull([2, null, 3])).toBe(5);
  });

  it('totalCostOf : somme des non nuls, null si les deux sont nuls', () => {
    expect(totalCostOf(null, null)).toBeNull();
    expect(totalCostOf(10, null)).toBe(10);
    expect(totalCostOf(10, 5)).toBe(15);
  });

  it('marginPctOf : null si net inconnu ou CA nul', () => {
    expect(marginPctOf(null, 100)).toBeNull();
    expect(marginPctOf(10, 0)).toBeNull();
    expect(marginPctOf(25, 100)).toBe(25);
  });

  it('buildKpis : net, marge, ticketing', () => {
    const k = buildKpis([rev('2026-01', 'a', 60), rev('2026-02', 'b', 40)], 7, [cost('2026-01', 'a', 20, null), cost('2026-02', 'b', 10, 10)]);
    expect(k).toEqual({ totalRevenue: 100, costMaterial: 30, costHr: 10, totalCost: 40, netRevenue: 60, marginPct: 60, ticketing: 7 });
  });

  it('buildKpis : couts absents donnent net, cout et marge nuls', () => {
    const k = buildKpis([rev('2026-01', 'a', 50)], 0, []);
    expect(k).toMatchObject({ totalRevenue: 50, totalCost: null, netRevenue: null, marginPct: null, costMaterial: null, costHr: null });
  });

  it('buildKpis : CA nul avec cout donne marge nulle mais net negatif', () => {
    const k = buildKpis([], 0, [cost('2026-01', 'a', 5, null)]);
    expect(k).toMatchObject({ totalRevenue: 0, netRevenue: -5, marginPct: null });
  });

  it('mergeMonthly : fusion, couts null conserves, tri', () => {
    const out = mergeMonthly(
      [rev('2026-02', 'a', 10), rev('2026-01', 'a', 5)],
      [cost('2026-01', 'a', 2, null), cost('2026-03', 'b', null, 4)],
    );
    expect(out).toEqual([
      { month: '2026-01', spaceId: 'a', revenue: 5, costMaterial: 2, costHr: null },
      { month: '2026-02', spaceId: 'a', revenue: 10, costMaterial: null, costHr: null },
      { month: '2026-03', spaceId: 'b', revenue: 0, costMaterial: null, costHr: 4 },
    ]);
  });

  it('countSpacesWithoutCost : espace sans ligne ou a couts nuls', () => {
    const spaces = [{ id: 'a', name: 'A', type: null }, { id: 'b', name: 'B', type: null }, { id: 'c', name: 'C', type: null }];
    expect(countSpacesWithoutCost(spaces, [cost('2026-01', 'a', 1, null), cost('2026-01', 'b', null, null)])).toBe(2);
  });

  it('spaceTypeFacets : compte par type, ignore les sans-type', () => {
    const f = spaceTypeFacets([
      { id: '1', name: 'x', type: 'Stadium' }, { id: '2', name: 'y', type: 'Stadium' },
      { id: '3', name: 'z', type: 'Arena' }, { id: '4', name: 'w', type: null },
    ]);
    expect(f).toEqual([{ id: 'Stadium', label: 'Stadium', count: 2 }, { id: 'Arena', label: 'Arena', count: 1 }]);
  });
});
