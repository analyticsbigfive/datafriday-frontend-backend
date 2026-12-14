/**
 * Mode « compter en unité réelle » côté réarmement / Commandes (MarketPrice.countInStockUnit).
 *
 * Une référence de stock (ingrédient, composant, menu item, Market Price) est en mode unité si
 * elle porte le drapeau à plat ou via son Market Price niché. Dans ce mode, le stock s'exprime en
 * unité réelle (« 300 L ») : pas de colis ni de fût, contenance effective 1.
 */

/** @param {object|null|undefined} ref */
export function isUnitModeReference(ref) {
  if (!ref) return false
  return ref.countInStockUnit === true || ref.marketPrice?.countInStockUnit === true
}

/** Vrai si au moins une des références est en mode unité. */
export function anyUnitModeReference(refs) {
  return (Array.isArray(refs) ? refs : []).some(isUnitModeReference)
}
