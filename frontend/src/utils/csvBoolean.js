/**
 * Lecture d'une cellule CSV booléenne (colonne countInStockUnit, etc.).
 * Valeurs vraies : oui, yes, true, vrai, 1, y, o, x. Fausses : non, no, false, faux, 0, n.
 * Insensible à la casse et aux espaces. Vide ou inconnu : false (case non cochée).
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function parseCsvBoolean(value) {
  const v = String(value ?? '').trim().toLowerCase()
  return ['oui', 'o', 'yes', 'y', 'true', 'vrai', '1', 'x'].includes(v)
}
