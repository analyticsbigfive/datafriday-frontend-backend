import { aggregateHrCost } from './fb-hr-cost.aggregate';
import { zoneManagerCost } from './fb-hr-zone-manager.util';

const ev = (o: Partial<Parameters<typeof aggregateHrCost>[0][number]>) => ({ spaceId: 's1', month: '2026-03', lineCount: 3, adjustedCost: 100, zoneManagerCost: 0, ...o });

describe('aggregateHrCost', () => {
  it('somme lignes activées et responsable de zone par espace-mois', () => {
    const rows = aggregateHrCost([ev({ adjustedCost: 100, zoneManagerCost: 20 }), ev({ adjustedCost: 50.555 })]);
    expect(rows).toEqual([{ month: '2026-03', spaceId: 's1', costHr: 170.56 }]);
  });

  it('un event sans ligne n apporte rien, ni son responsable de zone', () => {
    const rows = aggregateHrCost([ev({ adjustedCost: 80 }), ev({ lineCount: 0, adjustedCost: 0, zoneManagerCost: 999 })]);
    expect(rows[0].costHr).toBe(80);
  });

  it('null (et non 0) si aucun event de l espace-mois n a de ligne', () => {
    const rows = aggregateHrCost([ev({ lineCount: 0, adjustedCost: 0 })]);
    expect(rows).toEqual([{ month: '2026-03', spaceId: 's1', costHr: null }]);
  });

  it('des lignes toutes désactivées donnent 0 réel', () => {
    expect(aggregateHrCost([ev({ lineCount: 2, adjustedCost: 0 })])[0].costHr).toBe(0);
  });

  it('sépare les mois et les espaces', () => {
    const rows = aggregateHrCost([ev({}), ev({ month: '2026-04' }), ev({ spaceId: 's2' })]);
    expect(rows).toHaveLength(3);
  });
});

describe('zoneManagerCost', () => {
  it('rz x taux x amplitude', () => expect(zoneManagerCost(2, 15, 10)).toBe(300));
  it('0 sans responsable, taux ou amplitude', () => {
    expect(zoneManagerCost(0, 15, 10)).toBe(0);
    expect(zoneManagerCost(2, 0, 10)).toBe(0);
    expect(zoneManagerCost(2, 15, -1)).toBe(0);
  });
});
