import { resolveScopeIds } from './fb-article-scope.resolve';
import { FbArticleDim, FbDimensionMap } from './fb-dimension-map.types';

const dim = (id: string, over: Partial<FbArticleDim> = {}): FbArticleDim => ({
  menuItemId: id, typeId: null, typeName: null, categoryId: null, categoryName: null, brandId: null, brandName: null,
  industrial: [], supplier: [], costPerPiece: 0, comboChildren: [], ...over,
});
const map: FbDimensionMap = new Map([
  dim('a', { brandId: 'b1', supplier: [{ key: 's1', name: 'F', share: 1 }] }),
  dim('b', { brandId: 'b2', industrial: [{ key: 'i1', name: 'I', share: 1 }] }),
  dim('c', { comboChildren: [{ menuItemId: 'a', weight: 1, quantity: 1 }] }),
].map((d) => [d.menuItemId, d]));

describe('resolveScopeIds', () => {
  it('null sans filtre article', () => {
    expect(resolveScopeIds(map, {})).toBeNull();
    expect(resolveScopeIds(map, { articleTypes: [] })).toBeNull();
    expect(resolveScopeIds(map, { brandIds: [] })).toBeNull();
  });
  it('marque : article et combo qui le contient', () => {
    expect(resolveScopeIds(map, { brandIds: ['b1'] })?.sort()).toEqual(['a', 'c']);
  });
  it('filtres cumulés en ET', () => {
    expect(resolveScopeIds(map, { brandIds: ['b2'], industrialIds: ['i1'] })).toEqual(['b']);
    expect(resolveScopeIds(map, { brandIds: ['b1'], industrialIds: ['i1'] })).toEqual([]);
  });
  it('fournisseur inconnu : tableau vide, jamais tous', () => {
    expect(resolveScopeIds(map, { supplierIds: ['nope'] })).toEqual([]);
  });
  it('type et catégorie restreignent aussi le périmètre (coût matière), seuls ou avec une marque', () => {
    const m: FbDimensionMap = new Map([
      dim('a', { typeId: 't1', categoryId: 'c1', brandId: 'b1' }),
      dim('b', { typeId: 't2', categoryId: 'c1', brandId: 'b1' }),
      dim('x', { typeId: null }),
    ].map((d) => [d.menuItemId, d]));
    expect(resolveScopeIds(m, { articleTypes: ['t1'] })).toEqual(['a']);
    expect(resolveScopeIds(m, { articleCategories: ['c1'] })?.sort()).toEqual(['a', 'b']);
    expect(resolveScopeIds(m, { articleTypes: ['t2'], brandIds: ['b1'] })).toEqual(['b']);
    expect(resolveScopeIds(m, { articleTypes: ['t1'], brandIds: ['nope'] })).toEqual([]);
  });
});
