import type { ArticleDimension } from '../analyse/article-dimensions.service';
import { FB_UNSET_KEY, FB_UNSET_LABEL, FbArticleDim, FbDimensionMap, FbShare } from './fb-dimension-map.types';

/** Métadonnées de classement d'un article (type, catégorie, marque), lues en une requête. */
export interface FbItemMeta {
  id: string;
  typeId: string | null;
  categoryId: string | null;
  brandId: string | null;
  productType: { name: string } | null;
  productCategory: { name: string } | null;
  brand: { name: string } | null;
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** Parts de coût par fournisseur normalisées à 1. Fournisseur inconnu = clé « unset ». */
export function supplierSharesOf(costs: ArticleDimension['supplierCosts']): { shares: FbShare[]; costPerPiece: number } {
  const total = costs.reduce((s, c) => s + Math.max(0, c.unitCost), 0);
  if (total <= 0) return { shares: [], costPerPiece: 0 };
  const grouped = new Map<string, FbShare>();
  for (const c of costs) {
    const key = c.supplierId ?? FB_UNSET_KEY;
    const cur = grouped.get(key) ?? { key, name: c.supplierId ? c.name ?? FB_UNSET_LABEL : FB_UNSET_LABEL, share: 0 };
    cur.share += Math.max(0, c.unitCost) / total;
    grouped.set(key, cur);
  }
  const shares = [...grouped.values()].map((s) => ({ ...s, share: round4(s.share) })).sort((a, b) => b.share - a.share);
  return { shares, costPerPiece: total };
}

/** Carte menuItemId -> dimensions, à partir de ArticleDimensionsService et des métadonnées. */
export function buildDimensionMap(dims: ArticleDimension[], metas: FbItemMeta[]): FbDimensionMap {
  const metaOf = new Map(metas.map((m) => [m.id, m]));
  const map: FbDimensionMap = new Map();
  for (const d of dims) {
    const m = metaOf.get(d.menuItemId);
    const { shares, costPerPiece } = supplierSharesOf(d.supplierCosts);
    const entry: FbArticleDim = {
      menuItemId: d.menuItemId,
      typeId: m?.typeId ?? null,
      typeName: m?.productType?.name ?? null,
      categoryId: m?.categoryId ?? null,
      categoryName: m?.productCategory?.name ?? null,
      brandId: m?.brandId ?? null,
      brandName: m?.brand?.name ?? d.brandName ?? null,
      industrial: d.industrialShares.map((s) => ({ key: s.industrialId, name: s.name || FB_UNSET_LABEL, share: s.share })),
      supplier: shares,
      costPerPiece,
      comboChildren: d.comboChildren,
    };
    map.set(d.menuItemId, entry);
  }
  return map;
}
