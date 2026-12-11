import type { FbDistributionItemDto, FbDistributionsDto } from './dto/fb-dashboard.response.dto';
import type { FbPricedLine } from './fb-priced-sales.service';
import { FB_UNSET_KEY, FB_UNSET_LABEL, FbArticleDim, FbDimensionMap, FbShare } from './fb-dimension-map.types';

/** Accumulateur clé -> {label, valeur}. */
export class FbBucket {
  private readonly m = new Map<string, { label: string; value: number }>();
  add(key: string | null | undefined, label: string | null | undefined, value: number): void {
    if (!Number.isFinite(value) || value === 0) return;
    const k = key || FB_UNSET_KEY;
    const cur = this.m.get(k) ?? { label: key ? label || FB_UNSET_LABEL : FB_UNSET_LABEL, value: 0 };
    cur.value += value;
    this.m.set(k, cur);
  }
  /** Euros arrondis au centime, tri décroissant (clé en départage pour un ordre stable). */
  items(): FbDistributionItemDto[] {
    return [...this.m.entries()]
      .map(([key, v]) => ({ key, label: v.label, value: Math.round(v.value * 100) / 100 }))
      .filter((i) => i.value !== 0)
      .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  }
}

/** Ajoute `amount` réparti par parts ; liste vide = tout en « Non renseigné ». */
export function spreadByShares(bucket: FbBucket, shares: FbShare[], amount: number): void {
  if (!shares.length) return bucket.add(null, null, amount);
  for (const s of shares) bucket.add(s.key, s.name, amount * s.share);
}

/**
 * QUESTION OUVERTE BERTRAND (Q6) : industriel et marque en CA HT, ventilé comme l'Analyse
 * (CA x poids de combo x part d'industriel), et non en euros de coût matière.
 * Ce choix de métrique est isolé ici : renvoyer `line.unitCost * line.quantity` pour passer au coût.
 */
export function brandIndustrialMetric(line: FbPricedLine): number {
  return line.revenueHt;
}

/**
 * QUESTION OUVERTE BERTRAND (Q8) : coût d'un combo ventilé sur les enfants (pas porté par le combo),
 * pondéré par quantité x coût par pièce de chaque enfant. Renvoie les parts fournisseur du combo.
 */
export function comboSupplierShares(item: FbArticleDim, map: FbDimensionMap): FbShare[] {
  if (!item.comboChildren.length) return item.supplier;
  const grouped = new Map<string, FbShare>();
  let total = 0;
  for (const c of item.comboChildren) {
    const child = map.get(c.menuItemId);
    const w = c.quantity * (child?.costPerPiece ?? 0);
    if (!child || w <= 0) continue;
    total += w;
    for (const s of child.supplier) {
      const cur = grouped.get(s.key) ?? { key: s.key, name: s.name, share: 0 };
      cur.share += w * s.share;
      grouped.set(s.key, cur);
    }
  }
  if (total <= 0) return item.supplier;
  return [...grouped.values()].map((s) => ({ ...s, share: s.share / total }));
}

export interface FbDistributionOptions {
  /** Ids de type et de catégorie demandés (filtres) : null = pas de filtre. */
  articleTypes?: string[];
  articleCategories?: string[];
}

/** Une ligne passe-t-elle les filtres type et catégorie (articles non mappés exclus si filtre actif) ? */
export function passesTypeCategory(dim: FbArticleDim | undefined, o: FbDistributionOptions): boolean {
  if (o.articleTypes?.length && !(dim?.typeId && o.articleTypes.includes(dim.typeId))) return false;
  if (o.articleCategories?.length && !(dim?.categoryId && o.articleCategories.includes(dim.categoryId))) return false;
  return true;
}

export function computeDistributions(lines: FbPricedLine[], map: FbDimensionMap, o: FbDistributionOptions = {}): FbDistributionsDto {
  const type = new FbBucket();
  const category = new FbBucket();
  const industrial = new FbBucket();
  const brand = new FbBucket();
  const supplier = new FbBucket();
  for (const line of lines) {
    const dim = line.menuItemId ? map.get(line.menuItemId) : undefined;
    if (!passesTypeCategory(dim, o)) continue;
    type.add(dim?.typeId, dim?.typeName, line.revenueHt);
    category.add(dim?.categoryId, dim?.categoryName, line.revenueHt);
    const metric = brandIndustrialMetric(line);
    const leaves = dim?.comboChildren.length
      ? dim.comboChildren.map((c) => ({ dim: map.get(c.menuItemId), weight: c.weight }))
      : [{ dim, weight: 1 }];
    for (const leaf of leaves) {
      brand.add(leaf.dim?.brandId, leaf.dim?.brandName, metric * leaf.weight);
      spreadByShares(industrial, leaf.dim?.industrial ?? [], metric * leaf.weight);
    }
    // Coût inconnu (null) : jamais compté comme 0.
    if (dim && line.unitCost !== null) spreadByShares(supplier, comboSupplierShares(dim, map), line.quantity * line.unitCost);
  }
  return { articleType: type.items(), articleCategory: category.items(), industrial: industrial.items(), brand: brand.items(), supplierCost: supplier.items() };
}
