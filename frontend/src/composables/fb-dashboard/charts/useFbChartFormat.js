/**
 * Formatage des charts du Dashboard F&B : libellé de mois et valeur (euro ou pourcentage).
 * Une valeur null est rendue par le texte « non disponible » fourni, jamais par 0.
 */
import { formatCurrency, formatPercent } from '@/composables/useFormatters'
import { currentIntlLocale } from '@/composables/useNumberFormat'

export function formatMonthLabel(month) {
  const [y, m] = String(month).split('-')
  const d = new Date(Number(y), Number(m) - 1, 1)
  if (Number.isNaN(d.getTime())) return String(month)
  return new Intl.DateTimeFormat(currentIntlLocale(), { month: 'short', year: '2-digit' }).format(d)
}

export function makeValueFormatter(unit, noValueText) {
  return (v) => {
    if (v == null || !Number.isFinite(Number(v))) return noValueText
    return unit === 'percent' ? formatPercent(v, 1) : formatCurrency(v)
  }
}
