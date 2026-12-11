// État des filtres du Dashboard F&B : cross-filtering (toggle), reset, synchro URL.
// Pas de stockage navigateur : l'URL est la seule persistance.
import { computed, reactive, watch } from 'vue'
import {
  DEFAULT_PRESET, DONUT_DIMENSION_TO_KEY, LIST_KEYS, emptyFilters, fromUrlQuery, toApiParams, toUrlQuery,
} from './fbDashboardFilterModel'

/**
 * @param {{ route?: Object, router?: Object }} [nav] vue-router ; sans lui, pas de synchro URL.
 */
export function useFbDashboardFilters(nav = {}) {
  const filters = reactive(nav.route ? fromUrlQuery(nav.route.query) : emptyFilters())

  const apiParams = computed(() => toApiParams(filters))
  const activeCount = computed(
    () => LIST_KEYS.reduce((n, k) => n + filters[k].length, 0) + (filters.preset === DEFAULT_PRESET ? 0 : 1),
  )

  function toggle(key, value) {
    if (!LIST_KEYS.includes(key) || value == null || value === '') return
    const i = filters[key].indexOf(value)
    if (i >= 0) filters[key].splice(i, 1)
    else filters[key].push(value)
  }
  function setList(key, values) {
    if (LIST_KEYS.includes(key)) filters[key] = [...(values || [])]
  }
  function toggleDonut({ dimension, key } = {}) {
    const target = DONUT_DIMENSION_TO_KEY[dimension]
    if (target) toggle(target, key)
  }
  function toggleSpace(spaceId) { toggle('spaceIds', spaceId) }
  function setPeriod(preset, dateFrom = '', dateTo = '') {
    filters.preset = preset
    filters.dateFrom = preset === 'custom' ? dateFrom : ''
    filters.dateTo = preset === 'custom' ? dateTo : ''
  }
  function reset() { Object.assign(filters, emptyFilters()) }

  if (nav.route && nav.router) {
    watch(
      () => JSON.stringify(toUrlQuery(filters)),
      () => {
        const keep = Object.fromEntries(
          Object.entries(nav.route.query || {}).filter(([k]) => !k.startsWith('fb')),
        )
        nav.router.replace({ query: { ...keep, ...toUrlQuery(filters) } }).catch(() => {})
      },
    )
  }

  return { filters, apiParams, activeCount, toggle, setList, toggleDonut, toggleSpace, setPeriod, reset }
}
