import type { FbMonthlyCostRow } from './fb-costs.port';
import type { FbMaterialCostRow } from './fb-material-cost.aggregate';
import type { FbHrCostRow } from './fb-hr-cost.aggregate';

/** Fusion par (mois, espace) du coût matière et du coût RH. Les null sont conservés tels quels. */
export function mergeCosts(material: FbMaterialCostRow[], hr: FbHrCostRow[]): FbMonthlyCostRow[] {
  const acc = new Map<string, FbMonthlyCostRow>();
  const get = (month: string, spaceId: string) => {
    const key = `${month}|${spaceId}`;
    let row = acc.get(key);
    if (!row) acc.set(key, (row = { month, spaceId, costMaterial: null, costHr: null }));
    return row;
  };
  for (const m of material) get(m.month, m.spaceId).costMaterial = m.costMaterial;
  for (const h of hr) get(h.month, h.spaceId).costHr = h.costHr;
  return [...acc.values()].sort((a, b) => a.month.localeCompare(b.month) || a.spaceId.localeCompare(b.spaceId));
}
