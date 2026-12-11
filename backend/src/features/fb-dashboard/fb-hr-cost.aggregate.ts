/** Coût RH d'un event : lignes lues, coût des lignes activées, coût du responsable de zone. */
export interface FbEventHrCost {
  spaceId: string;
  month: string;
  lineCount: number;
  adjustedCost: number;
  zoneManagerCost: number;
}

export interface FbHrCostRow {
  month: string;
  spaceId: string;
  /** null = aucun event de l'espace-mois n'a de ligne de staff (jamais 0 par défaut). */
  costHr: number | null;
}

/**
 * Coût RH par (mois, espace). Un event sans ligne n'apporte rien ; un espace-mois dont aucun
 * event n'a de ligne vaut null. Le responsable de zone n'est compté que pour les events à lignes.
 */
export function aggregateHrCost(events: FbEventHrCost[]): FbHrCostRow[] {
  const acc = new Map<string, FbHrCostRow>();
  for (const e of events) {
    const key = `${e.month}|${e.spaceId}`;
    const row = acc.get(key) ?? { month: e.month, spaceId: e.spaceId, costHr: null };
    if (e.lineCount > 0) row.costHr = (row.costHr ?? 0) + e.adjustedCost + e.zoneManagerCost;
    acc.set(key, row);
  }
  return [...acc.values()].map((r) => ({ ...r, costHr: r.costHr === null ? null : Math.round(r.costHr * 100) / 100 }));
}
