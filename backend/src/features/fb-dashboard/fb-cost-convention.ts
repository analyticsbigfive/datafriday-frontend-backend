/** Coût d'un article connu à une date : forme commune au snapshot as-of et au repli courant. */
export interface FbArticleCost {
  totalCost: number;
  numberOfPieces: number | null;
}

/**
 * QUESTION OUVERTE BERTRAND (Q1) : coût matière unitaire d'un article vendu.
 * Choix par défaut = convention de l'Analyse (menuItemCostMap) : `MenuItem.totalCost`, le coût de
 * FOURNÉE, multiplié tel quel par la quantité vendue, sans division par `numberOfPieces`.
 * Alternative (Menu Item, StockCostResolver) : `totalCost / numberOfPieces` (coût par pièce).
 * Les deux coïncident pour une recette d'une pièce. Seule cette fonction porte ce choix.
 * Renvoie null si le coût est inconnu : jamais un 0 fabriqué.
 */
export function unitCostOf(cost: FbArticleCost | null | undefined): number | null {
  if (!cost || !Number.isFinite(cost.totalCost)) return null;
  return cost.totalCost;
}
