import { FbArticleDim, FbDimensionMap } from './fb-dimension-map.types';
import { comboSupplierShares, computeDistributions } from './fb-distribution.compute';
import type { FbPricedLine } from './fb-priced-sales.service';

const dim = (id: string, over: Partial<FbArticleDim> = {}): FbArticleDim => ({
  menuItemId: id, typeId: null, typeName: null, categoryId: null, categoryName: null, brandId: null, brandName: null,
  industrial: [], supplier: [], costPerPiece: 0, comboChildren: [], ...over,
});
const line = (menuItemId: string | null, revenueHt: number, quantity = 1, unitCost: number | null = null): FbPricedLine =>
  ({ spaceId: 's', month: '2026-01', eventId: 'e', menuItemId, quantity, revenueHt, unitCost });
const mapOf = (...d: FbArticleDim[]): FbDimensionMap => new Map(d.map((x) => [x.menuItemId, x]));

describe('computeDistributions', () => {
  it('range type et catégorie en CA, tri décroissant, Non renseigné pour vide et non mappé', () => {
    const map = mapOf(dim('a', { typeId: 't1', typeName: 'Boisson', categoryId: 'c1', categoryName: 'Bière' }), dim('b'));
    const r = computeDistributions([line('a', 30), line('b', 50), line(null, 5), line('a', 20)], map);
    expect(r.articleType).toEqual([
      { key: 'unset', label: 'Non renseigné', value: 55 },
      { key: 't1', label: 'Boisson', value: 50 },
    ]);
    expect(r.articleCategory.map((i) => i.key)).toEqual(['unset', 'c1']);
  });

  it('filtre type : exclut les non mappés', () => {
    const map = mapOf(dim('a', { typeId: 't1', typeName: 'X' }), dim('b'));
    const r = computeDistributions([line('a', 10), line('b', 99), line(null, 5)], map, { articleTypes: ['t1'] });
    expect(r.articleType).toEqual([{ key: 't1', label: 'X', value: 10 }]);
  });

  it('industriel : CA réparti par parts, combo déplié par poids', () => {
    const map = mapOf(
      dim('a', { industrial: [{ key: 'i1', name: 'Ind1', share: 0.75 }, { key: 'i2', name: 'Ind2', share: 0.25 }], brandId: 'b1', brandName: 'M1' }),
      dim('c', { comboChildren: [{ menuItemId: 'a', weight: 0.5, quantity: 1 }, { menuItemId: 'zz', weight: 0.5, quantity: 1 }] }),
    );
    const r = computeDistributions([line('c', 100)], map);
    expect(r.industrial).toEqual([
      { key: 'unset', label: 'Non renseigné', value: 50 },
      { key: 'i1', label: 'Ind1', value: 37.5 },
      { key: 'i2', label: 'Ind2', value: 12.5 },
    ]);
    expect(r.brand).toEqual([{ key: 'b1', label: 'M1', value: 50 }, { key: 'unset', label: 'Non renseigné', value: 50 }]);
  });

  it('coût fournisseur : quantité x coût x parts, coût inconnu ignoré', () => {
    const map = mapOf(dim('a', { supplier: [{ key: 's1', name: 'F1', share: 0.6 }, { key: 'unset', name: 'Non renseigné', share: 0.4 }], costPerPiece: 2 }));
    const r = computeDistributions([line('a', 100, 10, 2), line('a', 100, 5, null)], map);
    expect(r.supplierCost).toEqual([{ key: 's1', label: 'F1', value: 12 }, { key: 'unset', label: 'Non renseigné', value: 8 }]);
  });

  it('combo : parts fournisseur des enfants pondérées par quantité x coût, somme 1', () => {
    const map = mapOf(
      dim('a', { supplier: [{ key: 's1', name: 'F1', share: 1 }], costPerPiece: 1 }),
      dim('b', { supplier: [{ key: 's2', name: 'F2', share: 1 }], costPerPiece: 1 }),
      dim('c', { comboChildren: [{ menuItemId: 'a', weight: 0.5, quantity: 3 }, { menuItemId: 'b', weight: 0.5, quantity: 1 }] }),
    );
    const shares = comboSupplierShares(map.get('c')!, map);
    expect(shares.find((s) => s.key === 's1')!.share).toBeCloseTo(0.75);
    expect(shares.reduce((t, s) => t + s.share, 0)).toBeCloseTo(1);
  });
});
