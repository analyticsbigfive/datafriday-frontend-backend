import type { FbPricedLine } from './fb-priced-sales.service';

export interface FbMaterialCostRow {
  month: string;
  spaceId: string;
  /** null = aucune ligne à coût connu sur l'espace-mois (jamais 0 par défaut). */
  costMaterial: number | null;
}

/**
 * Coût matière par (mois, espace) : somme de quantité x coût unitaire des seules lignes à coût
 * connu. Une ligne sans coût n'est pas comptée à 0 : elle est ignorée. Si aucune ligne de
 * l'espace-mois n'a de coût, le résultat est null. Les espaces-mois sans vente n'apparaissent pas.
 */
export function aggregateMaterialCost(lines: FbPricedLine[]): FbMaterialCostRow[] {
  const acc = new Map<string, FbMaterialCostRow>();
  for (const l of lines) {
    const key = `${l.month}|${l.spaceId}`;
    const row = acc.get(key) ?? { month: l.month, spaceId: l.spaceId, costMaterial: null };
    if (l.unitCost !== null) row.costMaterial = (row.costMaterial ?? 0) + l.unitCost * l.quantity;
    acc.set(key, row);
  }
  return [...acc.values()].map((r) => ({ ...r, costMaterial: r.costMaterial === null ? null : Math.round(r.costMaterial * 100) / 100 }));
}
