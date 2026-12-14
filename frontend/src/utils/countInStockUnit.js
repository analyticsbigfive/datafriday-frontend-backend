import { normalizeStr } from '@/utils/predictiveAnalytics'
import { pickMarketPriceForName } from '@/utils/marketPricePackSize'

/**
 * Mode « compter en unité réelle » (MarketPrice.countInStockUnit) côté Logistique et Ventilation.
 * Quand il est actif, la contenance effective est 1 et il n'y a pas de type de conditionnement :
 * un niveau de stock qui porte un ancien unitsPerPack ne doit pas l'emporter.
 */

/**
 * Noms d'articles (normalisés) comptés en unité réelle d'après le catalogue Market Price.
 * Plusieurs lignes de même nom : la cochée prime (pickMarketPriceForName).
 *
 * @param {Array<object>|null|undefined} marketPrices lignes avec itemName et countInStockUnit
 * @returns {Set<string>}
 */
export function buildUnitModeNames(marketPrices) {
  const byName = new Map()
  for (const mp of Array.isArray(marketPrices) ? marketPrices : []) {
    const key = normalizeStr(mp?.itemName)
    if (!key) continue
    if (!byName.has(key)) byName.set(key, [])
    byName.get(key).push(mp)
  }
  const names = new Set()
  for (const [key, rows] of byName) {
    if (pickMarketPriceForName(rows, normalizeStr)?.countInStockUnit === true) names.add(key)
  }
  return names
}

/**
 * Un article est en mode unité si le catalogue le dit, ou si le référentiel le porte déjà
 * (unitsPerPack 1 et pas de type de conditionnement).
 *
 * @param {{name?:string, itemName?:string, unitsPerPack?:number|null, packagingType?:string|null}|null} item
 * @param {Set<string>|null} [unitNames] résultat de buildUnitModeNames
 */
export function isUnitModeItem(item, unitNames = null) {
  if (!item) return false
  const key = normalizeStr(item.name ?? item.itemName)
  if (key && unitNames?.has(key)) return true
  return Number(item.unitsPerPack) === 1 && !String(item.packagingType ?? '').trim()
}

/**
 * Contenance effective : 1 en mode unité (le niveau persisté ne prime pas), sinon la première
 * valeur positive de `candidates`, sinon null.
 */
export function effectiveUnitsPerPack(unitMode, ...candidates) {
  if (unitMode) return 1
  for (const c of candidates) {
    if (Number(c) > 0) return Number(c)
  }
  return null
}
