import type { FbKpisDto, FbMonthlyPointDto, FbSpaceDto } from './dto/fb-dashboard.response.dto';
import type { FbMonthlyCostRow } from './fb-costs.port';
import type { FbRevenueRow } from './fb-revenue.sql';

/** Somme des valeurs non nulles, `null` si toutes sont nulles ou si la liste est vide. */
export function sumOrNull(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => v != null);
  return present.length ? present.reduce((a, b) => a + b, 0) : null;
}

/** Cout total : `null` si matiere ET RH sont nuls, sinon somme des non nuls. */
export function totalCostOf(material: number | null, hr: number | null): number | null {
  return sumOrNull([material, hr]);
}

/** Marge % = net / CA x 100 ; `null` si net inconnu ou CA nul (indefini). */
export function marginPctOf(net: number | null, revenue: number): number | null {
  return net == null || !revenue ? null : (net / revenue) * 100;
}

export function buildKpis(revenueRows: FbRevenueRow[], ticketing: number, costRows: FbMonthlyCostRow[]): FbKpisDto {
  const totalRevenue = revenueRows.reduce((a, r) => a + r.revenue, 0);
  const costMaterial = sumOrNull(costRows.map((c) => c.costMaterial));
  const costHr = sumOrNull(costRows.map((c) => c.costHr));
  const totalCost = totalCostOf(costMaterial, costHr);
  const netRevenue = totalCost == null ? null : totalRevenue - totalCost;
  return { totalRevenue, netRevenue, totalCost, costMaterial, costHr, marginPct: marginPctOf(netRevenue, totalRevenue), ticketing };
}

/**
 * Fusion CA + couts par (mois, espace). Un cout absent ou null reste `null` (jamais 0 par
 * defaut) ; un CA absent vaut 0 (un cout peut exister sans vente).
 */
export function mergeMonthly(revenueRows: FbRevenueRow[], costRows: FbMonthlyCostRow[]): FbMonthlyPointDto[] {
  const byKey = new Map<string, FbMonthlyPointDto>();
  const slot = (month: string, spaceId: string) => {
    const key = `${month}|${spaceId}`;
    let p = byKey.get(key);
    if (!p) byKey.set(key, (p = { month, spaceId, revenue: 0, costMaterial: null, costHr: null }));
    return p;
  };
  for (const r of revenueRows) slot(r.month, r.spaceId).revenue += r.revenue;
  for (const c of costRows) {
    const p = slot(c.month, c.spaceId);
    p.costMaterial = sumOrNull([p.costMaterial, c.costMaterial]);
    p.costHr = sumOrNull([p.costHr, c.costHr]);
  }
  return [...byKey.values()].sort((a, b) => a.month.localeCompare(b.month) || a.spaceId.localeCompare(b.spaceId));
}

/** Espaces dont les couts matiere ET RH sont nuls (ou absents) sur toute la periode. */
export function countSpacesWithoutCost(spaces: FbSpaceDto[], costRows: FbMonthlyCostRow[]): number {
  const withCost = new Set(costRows.filter((c) => c.costMaterial != null || c.costHr != null).map((c) => c.spaceId));
  return spaces.filter((s) => !withCost.has(s.id)).length;
}
