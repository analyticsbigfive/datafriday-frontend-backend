/**
 * Calculs purs du chart principal du Dashboard F&B : agrégation mensuelle par espace,
 * net et marge (CA moins coût matière moins coût RH), cumul. Aucune dépendance Vue.
 * Une valeur sans donnée source vaut null (jamais 0), pour ne pas tracer un faux zéro.
 */

export const FB_REPORTS = ['revenue', 'net', 'cost', 'margin']

const KPI_TO_REPORT = {
  totalRevenue: 'revenue',
  netRevenue: 'net',
  totalCost: 'cost',
  margin: 'margin',
  marginPct: 'margin', // clé émise par FbKpiStrip
}

const REPORT_TO_KPI = { revenue: 'totalRevenue', net: 'netRevenue', cost: 'totalCost', margin: 'marginPct' }

/** KPI marqué correspondant à un rapport choisi dans le menu du chart. */
export function kpiForReport(report) {
  return REPORT_TO_KPI[report] || 'totalRevenue'
}

export function reportForKpi(kpiKey) {
  return KPI_TO_REPORT[kpiKey] || 'revenue'
}

export function toNum(v) {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** CA moins coûts. null si pas de CA ou aucun coût connu. */
export function netOf(revenue, costMaterial, costHr) {
  const rev = toNum(revenue)
  const mat = toNum(costMaterial)
  const hr = toNum(costHr)
  if (rev == null || (mat == null && hr == null)) return null
  return rev - (mat || 0) - (hr || 0)
}

/** Marge en % du CA. null si net inconnu ou CA nul. */
export function marginRate(revenue, costMaterial, costHr) {
  const rev = toNum(revenue)
  const net = netOf(revenue, costMaterial, costHr)
  if (net == null || !rev) return null
  return (net / rev) * 100
}

/** Somme glissante ; un null reste null à sa position mais ne casse pas le cumul. */
export function cumulate(values) {
  let acc = 0
  let seen = false
  return values.map((v) => {
    const n = toNum(v)
    if (n == null) return seen ? acc : null
    seen = true
    acc += n
    return acc
  })
}

function addNullable(a, b) {
  if (b == null) return a
  return (a == null ? 0 : a) + b
}

/** Cellules { revenue, mat, hr } sommées par (espace, mois) ; null = aucune donnée. */
export function aggregateCells(monthly) {
  const cells = new Map()
  for (const row of monthly || []) {
    if (!row || !row.month) continue
    const key = `${row.spaceId}|${row.month}`
    const cell = cells.get(key) || { revenue: null, mat: null, hr: null }
    cell.revenue = addNullable(cell.revenue, toNum(row.revenue))
    cell.mat = addNullable(cell.mat, toNum(row.costMaterial))
    cell.hr = addNullable(cell.hr, toNum(row.costHr))
    cells.set(key, cell)
  }
  return cells
}

export function listMonths(monthly) {
  return [...new Set((monthly || []).map((r) => r && r.month).filter(Boolean))].sort()
}

function hasAny(datasets) {
  return datasets.some((d) => d.data.some((v) => v != null))
}

function costSeries(months, spaces, cells, cumulative) {
  const sums = (field) =>
    months.map((m) => {
      let total = null
      for (const s of spaces) {
        const c = cells.get(`${s.id}|${m}`)
        if (c) total = addNullable(total, c[field])
      }
      return total
    })
  const hr = sums('hr')
  const mat = sums('mat')
  return [
    { key: 'hr', label: 'hr', data: cumulative ? cumulate(hr) : hr },
    { key: 'material', label: 'material', data: cumulative ? cumulate(mat) : mat },
  ]
}

function perSpaceSeries(months, spaces, cells, report, cumulative) {
  return spaces.map((s) => {
    const get = (m) => cells.get(`${s.id}|${m}`) || { revenue: null, mat: null, hr: null }
    let data
    if (report === 'revenue') {
      data = months.map((m) => get(m).revenue)
      if (cumulative) data = cumulate(data)
    } else if (report === 'net') {
      data = months.map((m) => {
        const c = get(m)
        return netOf(c.revenue, c.mat, c.hr)
      })
      if (cumulative) data = cumulate(data)
    } else {
      // Marge en % ; cumulée = net cumulé / CA cumulé (jamais une somme de pourcentages).
      let cumRev = 0
      let cumNet = 0
      let seenNet = false
      data = months.map((m) => {
        const c = get(m)
        if (!cumulative) return marginRate(c.revenue, c.mat, c.hr)
        const net = netOf(c.revenue, c.mat, c.hr)
        if (net != null) {
          seenNet = true
          cumNet += net
          cumRev += toNum(c.revenue) || 0
        }
        return seenNet && cumRev ? (cumNet / cumRev) * 100 : null
      })
    }
    return { key: String(s.id), spaceId: s.id, label: s.name, data }
  })
}

/**
 * @returns {{ months: string[], datasets: {key,label,spaceId?,data:(number|null)[]}[],
 *   stacked: boolean, unit: 'currency'|'percent', hasData: boolean }}
 * Pour le rapport 'cost', les datasets sont 'hr' et 'material' (labels i18n côté composant).
 */
export function buildMonthlySeries({ monthly, spaces, report, cumulative = false }) {
  const months = listMonths(monthly)
  const list = spaces || []
  const cells = aggregateCells(monthly)
  const datasets = report === 'cost'
    ? costSeries(months, list, cells, cumulative)
    : perSpaceSeries(months, list, cells, report, cumulative)
  return {
    months,
    datasets,
    stacked: report !== 'margin',
    unit: report === 'margin' ? 'percent' : 'currency',
    hasData: months.length > 0 && hasAny(datasets),
  }
}
