// Modèle pur des filtres du Dashboard F&B : dimensions, valeurs par défaut,
// (dé)sérialisation URL et paramètres d'API. Sans Vue, testable seul.
import { resolveDateBounds } from '@/utils/analyseDateBounds'

export const DEFAULT_PRESET = 'thisyear'

// Dimensions listes (clé d'état = nom du paramètre d'API).
export const LIST_KEYS = [
  'eventCategoryIds', 'eventTypeIds', 'eventSubcategoryIds', 'spaceIds', 'spaceTypes',
  'articleTypes', 'articleCategories', 'brandIds', 'industrialIds', 'supplierIds',
]

// Dimension de donut (clé de distributions) -> clé de filtre.
export const DONUT_DIMENSION_TO_KEY = {
  articleType: 'articleTypes',
  articleCategory: 'articleCategories',
  industrial: 'industrialIds',
  brand: 'brandIds',
  supplierCost: 'supplierIds',
}

export function emptyFilters() {
  const base = { preset: DEFAULT_PRESET, dateFrom: '', dateTo: '' }
  for (const k of LIST_KEYS) base[k] = []
  return base
}

const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Bornes AAAA-MM-JJ du filtre de période ; 'all' = aucune borne. */
export function resolvePeriod(filters, now = new Date()) {
  if (filters.preset === 'all') return { dateFrom: '', dateTo: '' }
  if (filters.preset === 'custom') return { dateFrom: filters.dateFrom || '', dateTo: filters.dateTo || '' }
  const { start, end } = resolveDateBounds({ timeRange: filters.preset }, { now })
  return { dateFrom: ymd(start), dateTo: ymd(end) }
}

/** Paramètres de GET /analytics/fb/dashboard (listes en tableaux, l'API les passe en CSV). */
export function toApiParams(filters, now = new Date()) {
  const out = resolvePeriod(filters, now)
  for (const k of LIST_KEYS) if (filters[k]?.length) out[k] = [...filters[k]]
  return out
}

/** Query d'URL : uniquement ce qui diffère du défaut. */
export function toUrlQuery(filters) {
  const q = {}
  if (filters.preset !== DEFAULT_PRESET) q.fbPeriod = filters.preset
  if (filters.preset === 'custom') {
    if (filters.dateFrom) q.fbFrom = filters.dateFrom
    if (filters.dateTo) q.fbTo = filters.dateTo
  }
  for (const k of LIST_KEYS) if (filters[k]?.length) q[`fb_${k}`] = filters[k].join(',')
  return q
}

export function fromUrlQuery(query = {}) {
  const f = emptyFilters()
  if (typeof query.fbPeriod === 'string') f.preset = query.fbPeriod
  if (typeof query.fbFrom === 'string') f.dateFrom = query.fbFrom
  if (typeof query.fbTo === 'string') f.dateTo = query.fbTo
  for (const k of LIST_KEYS) {
    const raw = query[`fb_${k}`]
    if (typeof raw === 'string' && raw) f[k] = raw.split(',').filter(Boolean)
  }
  return f
}
