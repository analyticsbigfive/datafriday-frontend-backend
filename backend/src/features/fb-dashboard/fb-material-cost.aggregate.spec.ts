import { aggregateMaterialCost } from './fb-material-cost.aggregate';
import type { FbPricedLine } from './fb-priced-sales.service';
import { unitCostOf } from './fb-cost-convention';

const line = (o: Partial<FbPricedLine>): FbPricedLine => ({ spaceId: 's1', month: '2026-03', eventId: 'e1', menuItemId: 'm1', quantity: 10, revenueHt: 100, unitCost: 2, ...o });

describe('aggregateMaterialCost', () => {
  it('somme quantité x coût unitaire par espace-mois', () => {
    expect(aggregateMaterialCost([line({}), line({ quantity: 5, unitCost: 1.005 })])).toEqual([{ month: '2026-03', spaceId: 's1', costMaterial: 25.03 }]);
  });
  it('ignore les lignes sans coût mais garde les autres', () => {
    expect(aggregateMaterialCost([line({}), line({ unitCost: null })])[0].costMaterial).toBe(20);
  });
  it('null quand aucune ligne n a de coût, 0 réel conservé', () => {
    expect(aggregateMaterialCost([line({ unitCost: null })])[0].costMaterial).toBeNull();
    expect(aggregateMaterialCost([line({ unitCost: 0 })])[0].costMaterial).toBe(0);
  });
});

describe('unitCostOf', () => {
  it('coût de fournée tel quel, null si inconnu', () => {
    expect(unitCostOf({ totalCost: 6, numberOfPieces: 3 })).toBe(6);
    expect(unitCostOf(undefined)).toBeNull();
    expect(unitCostOf({ totalCost: NaN, numberOfPieces: null })).toBeNull();
  });
});
