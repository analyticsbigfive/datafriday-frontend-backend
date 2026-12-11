import { buildDimensionMap, supplierSharesOf } from './fb-dimension-map.build';

describe('supplierSharesOf', () => {
  it('normalise à 1 et regroupe les fournisseurs inconnus', () => {
    const { shares, costPerPiece } = supplierSharesOf([
      { supplierId: 's1', name: 'F1', unitCost: 3 },
      { supplierId: null, name: null, unitCost: 1 },
    ]);
    expect(costPerPiece).toBe(4);
    expect(shares).toEqual([{ key: 's1', name: 'F1', share: 0.75 }, { key: 'unset', name: 'Non renseigné', share: 0.25 }]);
  });
  it('coût nul : aucune part', () => {
    expect(supplierSharesOf([{ supplierId: 's1', name: 'F1', unitCost: 0 }]).shares).toEqual([]);
  });
});

describe('buildDimensionMap', () => {
  it('type et catégorie vides restent null', () => {
    const map = buildDimensionMap(
      [{ menuItemId: 'a', brandName: null, industrialShares: [], supplierCosts: [], promotion: null, comboChildren: [] }],
      [{ id: 'a', typeId: null, categoryId: null, brandId: null, productType: null, productCategory: null, brand: null }],
    );
    expect(map.get('a')).toMatchObject({ typeId: null, typeName: null, categoryId: null, costPerPiece: 0 });
  });
});
