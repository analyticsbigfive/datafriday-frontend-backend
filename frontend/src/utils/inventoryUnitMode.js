/**
 * Mode « unité réelle » du comptage d'inventaire (Market Price coché « compter en unité ») :
 * 1 unité par unité, aucun conditionnement, un seul champ « Quantité (L) ». Le champ emballé
 * reste affiché si un comptage historique y porte déjà une valeur, pour ne rien masquer du total.
 *
 * @param {{countInStockUnit?:boolean, inventoryQuantityPackaged?:number, inventoryPackaging?:string|null}|null} item
 * @param {number|string|null|undefined} packedCount comptage emballé déjà saisi (packedUnits)
 * @returns {boolean}
 */
export function isUnitMode(item, packedCount) {
  const q = Number(item?.inventoryQuantityPackaged)
  if (item?.countInStockUnit !== true || q !== 1 || item?.inventoryPackaging) return false
  const packed = Number(packedCount)
  return !(Number.isFinite(packed) && packed > 0)
}
