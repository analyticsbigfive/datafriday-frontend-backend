/**
 * Lignes de donut du Dashboard F&B : normalise {key,label,value}, trie par valeur
 * décroissante, calcule total, part et couleur stable (couleur par rang).
 */
import { SHOP_COLORS } from '@/constants/analyseColors'

export function buildDonutRows(distribution) {
  const clean = (distribution || [])
    .map((d) => ({ key: d.key, label: d.label, value: Number(d.value) || 0 }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value)
  const total = clean.reduce((s, d) => s + d.value, 0)
  return {
    total,
    rows: clean.map((d, i) => ({
      ...d,
      share: total ? (d.value / total) * 100 : 0,
      color: SHOP_COLORS[i % SHOP_COLORS.length],
    })),
  }
}
