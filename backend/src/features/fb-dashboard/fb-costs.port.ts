import type { FbQueryContext } from './fb-dashboard.ports';

/** Coût mensuel d'un espace. `null` = coût non renseigné (jamais 0 par défaut). */
export interface FbMonthlyCostRow {
  month: string; // 'YYYY-MM'
  spaceId: string;
  costMaterial: number | null;
  costHr: number | null;
}

/**
 * Port des coûts (matière et RH) du Dashboard F&B. Implémenté par le lot 1b-ii.
 * Consommé par la série mensuelle et les KPI (lot 1b-i). Les règles encore ouvertes
 * (coût de fournée ou par pièce, mois de rattachement, RH prévu ou ajusté) sont isolées
 * dans l'implémentation, jamais dans les consommateurs.
 */
export abstract class FbCostsPort {
  abstract monthly(ctx: FbQueryContext): Promise<FbMonthlyCostRow[]>;
}
