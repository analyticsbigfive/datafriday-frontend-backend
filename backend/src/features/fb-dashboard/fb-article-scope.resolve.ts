import type { FbDashboardFilters } from './fb-dashboard.ports';
import type { FbArticleDim, FbDimensionMap } from './fb-dimension-map.types';

const hasPartFilter = (f: FbDashboardFilters) => !!(f.brandIds?.length || f.industrialIds?.length || f.supplierIds?.length);

/**
 * Vrai si au moins un filtre article est actif : marque, industriel, fournisseur, type ou catégorie.
 * Type et catégorie doivent restreindre le coût matière comme le CA (sinon le net mélange un CA filtré
 * et un coût complet).
 */
export function hasArticleScopeFilter(f: FbDashboardFilters): boolean {
  return hasPartFilter(f) || !!(f.articleTypes?.length || f.articleCategories?.length);
}

const has = (wanted: string[] | undefined, got: Array<string | null | undefined>) =>
  !wanted?.length || got.some((g) => !!g && wanted.includes(g));

/** Critères d'un article lui-même, tous filtres actifs cumulés (ET), sans regarder ses enfants. */
function matchesSelf(dim: FbArticleDim, f: FbDashboardFilters): boolean {
  return has(f.brandIds, [dim.brandId]) && has(f.industrialIds, dim.industrial.map((s) => s.key)) && has(f.supplierIds, dim.supplier.map((s) => s.key));
}

/**
 * QUESTION OUVERTE BERTRAND (Q7) : un filtre marque, industriel ou fournisseur retient les articles
 * qui CONTIENNENT cette valeur (leur CA entier est compté), pas seulement la part du CA. Un combo
 * est retenu si l'un de ses enfants correspond. Seule cette fonction porte le choix : pour une
 * part pondérée, il faudrait ventiler le CA dans FbDistribution et dans fb-revenue.sql.
 */
export function articleMatchesFilters(dim: FbArticleDim, map: FbDimensionMap, f: FbDashboardFilters): boolean {
  // Type et catégorie portent sur l'article lui-même (un combo garde son propre type, comme la répartition).
  if (f.articleTypes?.length && !(dim.typeId && f.articleTypes.includes(dim.typeId))) return false;
  if (f.articleCategories?.length && !(dim.categoryId && f.articleCategories.includes(dim.categoryId))) return false;
  if (!hasPartFilter(f)) return true;
  if (matchesSelf(dim, f)) return true;
  return dim.comboChildren.some((c) => {
    const child = map.get(c.menuItemId);
    return !!child && matchesSelf(child, f);
  });
}

/** Ids des articles retenus ; null si aucun filtre article. */
export function resolveScopeIds(map: FbDimensionMap, f: FbDashboardFilters): string[] | null {
  if (!hasArticleScopeFilter(f)) return null;
  const out: string[] = [];
  for (const dim of map.values()) if (articleMatchesFilters(dim, map, f)) out.push(dim.menuItemId);
  return out;
}
