export type MarketPricePackFields = {
  packedUnits?: number | null;
  unitsPerPurchase?: number | null;
  inventoryPackaging?: string | null;
  purchasePackaging?: string | null;
  /** Vrai : stock et comptage dans l'unite reelle (MarketPrice.unit), contenance 1, pas de conditionnement. */
  countInStockUnit?: boolean | null;
};

const normalizePackaging = (v: string | null | undefined): string =>
  String(v ?? '').replace(/\s+/g, '').toLowerCase();

/**
 * Contenance d'un Market Price (unités de base par colis), lue a un seul endroit.
 * 1. packedUnits > 1 : valeur saisie pour le stockage.
 * 2. Sinon, stockage et achat de meme type (sans casse ni espaces) et unitsPerPurchase > 1 :
 *    le colis stocke est le colis achete, on prend unitsPerPurchase.
 * 3. Sinon packedUnits > 0 (donc 1).
 * 4. Sinon null (contenance inconnue).
 */
export function marketPricePackSize(mp: MarketPricePackFields | null | undefined): number | null {
  if (!mp) return null;
  if (mp.countInStockUnit === true) return 1;
  const packed = Number(mp.packedUnits);
  if (Number.isFinite(packed) && packed > 1) return packed;
  const inv = normalizePackaging(mp.inventoryPackaging);
  const purchase = normalizePackaging(mp.purchasePackaging);
  const perPurchase = Number(mp.unitsPerPurchase);
  if (inv && inv === purchase && Number.isFinite(perPurchase) && perPurchase > 1) return perPurchase;
  if (Number.isFinite(packed) && packed > 0) return packed;
  return null;
}

/** Type de conditionnement stocke : null quand le comptage se fait dans l'unite reelle. */
export function packagingTypeOf(
  mp: (MarketPricePackFields & { inventoryPackaging?: string | null }) | null | undefined,
): string | null {
  if (!mp || mp.countInStockUnit === true) return null;
  return mp.inventoryPackaging ?? null;
}

/**
 * Parmi plusieurs lignes Market Price de meme nom (fournisseurs), la ligne cochee
 * « compter en unite » prime, sinon la premiere dans l'ordre d'entree.
 */
export function pickMarketPriceForName<T extends { countInStockUnit?: boolean | null }>(
  rows: readonly T[] | null | undefined,
): T | null {
  if (!rows || rows.length === 0) return null;
  return rows.find((r) => r.countInStockUnit === true) ?? rows[0];
}
